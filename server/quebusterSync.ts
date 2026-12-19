import fs from 'node:fs';
import path from 'node:path';
import { chromium, type BrowserContext, type Locator, type Page } from 'playwright-core';
import { stockWatcher } from './stockWatcher.ts';

export interface QuebusterConfig {
  reportUrl: string;
  exportSelector: string;
  intervalMinutes: number;
  enabled: boolean;
  headless: boolean;
}

export type QuebusterRunState =
  | 'idle'
  | 'login-open'
  | 'syncing'
  | 'needs-login'
  | 'error';

export interface QuebusterStatus {
  config: QuebusterConfig;
  state: QuebusterRunState;
  profileExists: boolean;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  nextRunAt: string | null;
  lastDownloadedFile: string | null;
  lastError: string | null;
  lastVisitedUrl: string | null;
  hasErrorScreenshot: boolean;
}

const DEFAULT_CONFIG: QuebusterConfig = {
  reportUrl: 'https://report.queuebuster.co/reports/storeWiseStockLevel',
  exportSelector: '',
  intervalMinutes: 60,
  enabled: false,
  headless: true,
};

function findWindowsBrowserExecutable(): { channel?: 'chrome' | 'msedge'; executablePath?: string } {
  if (process.platform !== 'win32') {
    return { channel: 'chrome' };
  }
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const exe of candidates) {
    if (exe && fs.existsSync(exe)) {
      return { executablePath: exe };
    }
  }
  return { channel: 'chrome' };
}

async function launchPersistentBrowser(
  profileDir: string,
  headless: boolean,
): Promise<BrowserContext> {
  fs.mkdirSync(profileDir, { recursive: true });

  const browserChoice = findWindowsBrowserExecutable();
  try {
    return await chromium.launchPersistentContext(profileDir, {
      ...browserChoice,
      headless,
      acceptDownloads: true,
      viewport: headless ? { width: 1440, height: 900 } : null,
      args: ['--disable-blink-features=AutomationControlled'],
    });
  } catch (err) {
    if (browserChoice.channel === 'chrome') {
      return await chromium.launchPersistentContext(profileDir, {
        channel: 'msedge',
        headless,
        acceptDownloads: true,
        viewport: headless ? { width: 1440, height: 900 } : null,
        args: ['--disable-blink-features=AutomationControlled'],
      });
    }
    throw err;
  }
}

async function isLoginScreen(page: Page): Promise<boolean> {
  const url = page.url().toLowerCase();
  if (/\/(login|signin|sign-in|auth)\b/.test(url)) {
    return true;
  }
  try {
    const pwVisible = await page.locator('input[type="password"]').first().isVisible();
    if (pwVisible) return true;
  } catch {
    // ignore
  }
  return false;
}

async function firstVisible(locator: Locator): Promise<Locator | null> {
  const count = await locator.count();
  for (let i = 0; i < Math.min(count, 10); i++) {
    const item = locator.nth(i);
    try {
      if (await item.isVisible()) {
        return item;
      }
    } catch {
      // ignore
    }
  }
  return null;
}

async function prepareReportTable(page: Page): Promise<void> {
  // QueueBuster's Stock Level page loads empty ("No Rows To Show") until the blue Apply button is clicked.
  const applyBtn = await firstVisible(
    page.getByRole('button', { name: /^apply$/i }),
  );
  if (!applyBtn) {
    return;
  }

  await applyBtn.click();
  // Wait for grid rows to populate ("No Rows To Show" disappears) or network to settle
  await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {});
  await page
    .locator('text=No Rows To Show')
    .waitFor({ state: 'hidden', timeout: 15_000 })
    .catch(() => {});
  await page.waitForTimeout(1200);
}

async function detectDownloadedExtension(filePath: string, suggested: string): Promise<'.xlsx' | '.csv'> {
  const ext = path.extname(suggested).toLowerCase();
  if (ext === '.xlsx' || ext === '.csv') {
    return ext;
  }
  const fh = await fs.promises.open(filePath, 'r');
  try {
    const buf = Buffer.alloc(4);
    const { bytesRead } = await fh.read(buf, 0, 4, 0);
    if (bytesRead >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
      return '.xlsx';
    }
    return '.csv';
  } finally {
    await fh.close();
  }
}

async function clickExportAndDownload(
  page: Page,
  customSelector: string,
  destDir: string,
): Promise<{ filePath: string; fileName: string }> {
  // Listen at BrowserContext level because QueueBuster's Store Wise Stock Level
  // opens a new S3 tab/popup to initiate the CSV download.
  const downloadPromise = page.context().waitForEvent('download', { timeout: 90_000 });

  let clickedTarget = false;
  const trimmed = customSelector.trim();

  if (trimmed) {
    const looksLikeCss =
      trimmed.startsWith('.') ||
      trimmed.startsWith('#') ||
      trimmed.startsWith('[') ||
      trimmed.startsWith('/') ||
      trimmed.includes('>') ||
      trimmed.includes('=');

    if (looksLikeCss) {
      const loc = await firstVisible(page.locator(trimmed));
      if (!loc) {
        throw new Error(`Could not find visible export element matching "${trimmed}".`);
      }
      await loc.click();
      clickedTarget = true;
    } else {
      const byRole =
        (await firstVisible(page.getByRole('button', { name: trimmed }))) ||
        (await firstVisible(page.getByRole('link', { name: trimmed }))) ||
        (await firstVisible(page.locator(`[title*="${trimmed}" i], [aria-label*="${trimmed}" i]`))) ||
        (await firstVisible(page.getByText(trimmed, { exact: false })));
      if (!byRole) {
        throw new Error(`Could not find visible export button/text "${trimmed}".`);
      }
      await byRole.click();
      clickedTarget = true;
    }
  } else {
    const directExport =
      (await firstVisible(
        page.locator(
          '[title*="Download Excel" i], [aria-label*="Download Excel" i], [data-original-title*="Download Excel" i], [data-tooltip*="Download Excel" i]',
        ),
      )) ||
      (await firstVisible(
        page.getByRole('button', {
          name: /export.*(excel|xlsx|csv)|download.*(excel|xlsx|csv)/i,
        }),
      )) ||
      (await firstVisible(
        page.getByRole('link', {
          name: /export.*(excel|xlsx|csv)|download.*(excel|xlsx|csv)/i,
        }),
      )) ||
      // QueueBuster Store Wise Stock Level has a primary "Download" button
      (await firstVisible(page.getByRole('button', { name: /^download$/i }))) ||
      // QueueBuster Stock Level toolbar places [Download Excel icon] [CSV/Copy icon] [Apply]
      (await firstVisible(
        page.locator(
          'button:has(~ button:has-text("Apply")), button:has(~ button:has-text("APPLY"))',
        ),
      )) ||
      (await firstVisible(
        page.locator(
          'xpath=//button[translate(normalize-space(.), "apply", "APPLY")="APPLY"]/..//button[not(translate(normalize-space(.), "apply", "APPLY")="APPLY")]',
        ),
      ));

    if (directExport) {
      await directExport.click();
      clickedTarget = true;
    } else {
      const genericExport =
        (await firstVisible(page.getByRole('button', { name: /\b(export|download)\b/i }))) ||
        (await firstVisible(page.getByRole('link', { name: /\b(export|download)\b/i }))) ||
        (await firstVisible(
          page.locator('[data-testid*="export" i], [aria-label*="export" i], [title*="export" i]'),
        ));

      if (genericExport) {
        await genericExport.click();
        clickedTarget = true;

        // Only click a secondary format item if a dropdown menu actually opens
        const quickRace = await Promise.race([
          downloadPromise.then((d) => ({ type: 'download' as const, d })),
          new Promise<{ type: 'wait' }>((r) => setTimeout(() => r({ type: 'wait' }), 2500)),
        ]);

        if (quickRace.type === 'wait') {
          const menuChoice =
            (await firstVisible(page.getByRole('menuitem', { name: /excel|xlsx|csv/i }))) ||
            (await firstVisible(page.locator('[role="menu"] button:has-text("Excel"), [role="menu"] button:has-text("CSV")')));
          if (menuChoice) {
            await menuChoice.click();
          }
        }
      }
    }
  }

  if (!clickedTarget) {
    throw new Error(
      'Could not auto-detect the Download Excel button on this page. Set the Export Button Text or CSS Selector in QueueBuster Sync settings.',
    );
  }

  const download = await downloadPromise;
  const failure = await download.failure();
  if (failure) {
    throw new Error(`QueueBuster download failed: ${failure}`);
  }
  const tempPath = await download.path();
  const suggested = download.suggestedFilename() || 'quebuster_stock_level';
  const resolvedExt = tempPath
    ? await detectDownloadedExtension(tempPath, suggested)
    : path.extname(suggested).toLowerCase() === '.csv'
      ? '.csv'
      : '.xlsx';

  fs.mkdirSync(destDir, { recursive: true });
  const safeBase = suggested.replace(/[^a-zA-Z0-9._-]+/g, '_');
  const stem = path.basename(safeBase, path.extname(safeBase)) || 'quebuster_stock_level';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const fileName = `quebuster_stock_${stem}_${stamp}${resolvedExt}`;
  const destPath = path.join(destDir, fileName);

  await download.saveAs(destPath);
  return { filePath: destPath, fileName };
}

class QuebusterSyncManager {
  private readonly runtimeDir: string;
  private readonly configPath: string;
  private readonly profileDir: string;
  private readonly errorShotPath: string;
  private config: QuebusterConfig;
  private state: QuebusterRunState = 'idle';
  private loginContext: BrowserContext | null = null;
  private timer: NodeJS.Timeout | null = null;
  private lastRunAt: string | null = null;
  private lastSuccessAt: string | null = null;
  private nextRunAt: string | null = null;
  private lastDownloadedFile: string | null = null;
  private lastError: string | null = null;
  private lastVisitedUrl: string | null = null;

  constructor(runtimeDir: string) {
    this.runtimeDir = runtimeDir;
    this.configPath = path.join(runtimeDir, 'quebuster-config.json');
    this.profileDir = path.join(runtimeDir, 'quebuster-browser-profile');
    this.errorShotPath = path.join(runtimeDir, 'quebuster-last-error.png');
    this.config = this.loadConfig();
    this.applySchedule();

    const cleanup = () => {
      if (this.loginContext) {
        void this.loginContext.close().catch(() => {});
      }
    };
    process.once('exit', cleanup);
  }

  private loadConfig(): QuebusterConfig {
    try {
      if (fs.existsSync(this.configPath)) {
        const raw = JSON.parse(fs.readFileSync(this.configPath, 'utf8')) as Partial<QuebusterConfig>;
        return {
          reportUrl: typeof raw.reportUrl === 'string' ? raw.reportUrl.trim() : '',
          exportSelector: typeof raw.exportSelector === 'string' ? raw.exportSelector.trim() : '',
          intervalMinutes: Math.min(720, Math.max(15, Number(raw.intervalMinutes) || 60)),
          enabled: Boolean(raw.enabled),
          headless: raw.headless !== false,
        };
      }
    } catch {
      // ignore corrupted config
    }
    return { ...DEFAULT_CONFIG };
  }

  private saveConfig(): void {
    fs.mkdirSync(this.runtimeDir, { recursive: true });
    fs.writeFileSync(this.configPath, `${JSON.stringify(this.config, null, 2)}\n`, 'utf8');
  }

  private applySchedule(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.nextRunAt = null;

    if (!this.config.enabled || !this.config.reportUrl) {
      return;
    }

    const ms = this.config.intervalMinutes * 60 * 1000;
    this.nextRunAt = new Date(Date.now() + ms).toISOString();
    this.timer = setInterval(() => {
      this.nextRunAt = new Date(Date.now() + ms).toISOString();
      void this.syncNow();
    }, ms);
    this.timer.unref();
  }

  getStatus(): QuebusterStatus {
    return {
      config: { ...this.config },
      state: this.state,
      profileExists: fs.existsSync(this.profileDir),
      lastRunAt: this.lastRunAt,
      lastSuccessAt: this.lastSuccessAt,
      nextRunAt: this.nextRunAt,
      lastDownloadedFile: this.lastDownloadedFile,
      lastError: this.lastError,
      lastVisitedUrl: this.lastVisitedUrl,
      hasErrorScreenshot: fs.existsSync(this.errorShotPath),
    };
  }

  getErrorScreenshotPath(): string | null {
    return fs.existsSync(this.errorShotPath) ? this.errorShotPath : null;
  }

  updateConfig(patch: Partial<QuebusterConfig>): QuebusterStatus {
    this.config = {
      reportUrl:
        typeof patch.reportUrl === 'string' ? patch.reportUrl.trim() : this.config.reportUrl,
      exportSelector:
        typeof patch.exportSelector === 'string'
          ? patch.exportSelector.trim()
          : this.config.exportSelector,
      intervalMinutes:
        patch.intervalMinutes !== undefined
          ? Math.min(720, Math.max(15, Math.round(Number(patch.intervalMinutes) || 60)))
          : this.config.intervalMinutes,
      enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : this.config.enabled,
      headless: patch.headless !== undefined ? Boolean(patch.headless) : this.config.headless,
    };
    this.saveConfig();
    this.applySchedule();
    return this.getStatus();
  }

  async openLoginBrowser(targetUrl?: string): Promise<QuebusterStatus> {
    if (this.state === 'syncing') {
      throw new Error('Wait for the current sync run to finish before opening the login browser.');
    }
    if (this.loginContext) {
      return this.getStatus();
    }

    const url = (targetUrl || this.config.reportUrl || 'https://www.quebuster.com/').trim();
    this.lastError = null;
    this.state = 'login-open';

    const ctx = await launchPersistentBrowser(this.profileDir, false);
    this.loginContext = ctx;

    const attachPageTracker = (p: Page) => {
      const trackUrl = () => {
        const current = p.url();
        if (current && current !== 'about:blank') {
          this.lastVisitedUrl = current;
        }
      };
      p.on('framenavigated', trackUrl);
      trackUrl();
    };

    const page = ctx.pages()[0] || (await ctx.newPage());
    attachPageTracker(page);
    ctx.on('page', attachPageTracker);

    ctx.on('close', () => {
      this.loginContext = null;
      if (this.state === 'login-open') {
        this.state = 'idle';
      }
    });

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => {});
    return this.getStatus();
  }

  async closeLoginBrowser(): Promise<QuebusterStatus> {
    if (this.loginContext) {
      const ctx = this.loginContext;
      this.loginContext = null;
      await ctx.close().catch(() => {});
    }
    if (this.state === 'login-open') {
      this.state = 'idle';
    }
    return this.getStatus();
  }

  triggerSync(): QuebusterStatus {
    if (this.state === 'login-open') {
      throw new Error('Close the QueueBuster login browser window before running Sync Now.');
    }
    if (this.state === 'syncing') {
      return this.getStatus();
    }
    if (!this.config.reportUrl) {
      throw new Error('Enter your QueueBuster Stock Report URL first.');
    }

    this.state = 'syncing';
    this.lastRunAt = new Date().toISOString();
    this.lastError = null;
    void this.executeSync();
    return this.getStatus();
  }

  async syncNow(): Promise<QuebusterStatus> {
    this.triggerSync();
    while (this.state === 'syncing') {
      await new Promise((r) => setTimeout(r, 250));
    }
    return this.getStatus();
  }

  private async executeSync(): Promise<void> {
    let ctx: BrowserContext | null = null;
    try {
      ctx = await launchPersistentBrowser(
        this.profileDir,
        this.config.headless,
      );
      const page = ctx.pages()[0] || (await ctx.newPage());
      let targetUrl = this.config.reportUrl.trim();
      if (/^https?:\/\/manage\.queuebuster\.co(\/home)?\/?$/i.test(targetUrl)) {
        targetUrl = 'https://report.queuebuster.co/reports/storeWiseStockLevel';
      }
      await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
      await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
      await page.waitForTimeout(1500);

      if (await isLoginScreen(page)) {
        await page.screenshot({ path: this.errorShotPath, fullPage: false }).catch(() => {});
        this.state = 'needs-login';
        this.lastError =
          'QueueBuster login session expired. Click "Open Login Browser" to sign in again.';
        return;
      }

      await prepareReportTable(page);

      const { filePath, fileName } = await clickExportAndDownload(
        page,
        this.config.exportSelector,
        stockWatcher.watchDir,
      );

      await stockWatcher.ingestFileNow(filePath, fileName);

      this.lastDownloadedFile = fileName;
      this.lastSuccessAt = new Date().toISOString();
      this.lastError = null;
      this.state = 'idle';
    } catch (err) {
      if (ctx) {
        const page = ctx.pages()[0];
        if (page) {
          await page.screenshot({ path: this.errorShotPath, fullPage: false }).catch(() => {});
        }
      }
      this.state = 'error';
      this.lastError = err instanceof Error ? err.message : 'QueueBuster sync failed.';
    } finally {
      if (ctx) {
        await ctx.close().catch(() => {});
      }
    }
  }
}

export const quebusterSync = new QuebusterSyncManager(path.resolve(process.cwd(), 'runtime'));
