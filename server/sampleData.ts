import crypto from 'node:crypto';
import type { IngestJob } from '../src/types/pio.ts';
import { matchHeaders } from './schema.ts';
import { jobManager, SliceBuilder } from './ingest.ts';
import { analyticsStore } from './store.ts';

interface CatalogItem {
  id: string;
  name: string;
  category: string;
  brand: string;
  subCategory: string;
  barcode: string;
  hsn: string;
  unit: 'Kilogram' | 'Piece';
  size: string;
  mrp: number;
  weight: number;
}

const CATALOG: CatalogItem[] = [
  { id: '32522', name: 'Almond Regular', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Almonds', barcode: 'DG100001', hsn: '8021200', unit: 'Kilogram', size: 'Loose', mrp: 1240, weight: 28 },
  { id: '32525', name: 'Almond Jumbo', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Almonds', barcode: 'DG100004', hsn: '8021200', unit: 'Kilogram', size: 'Loose', mrp: 1480, weight: 24 },
  { id: '33407', name: 'Cashew Regular 320', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Cashew', barcode: 'DG100012', hsn: '8013220', unit: 'Kilogram', size: 'Loose', mrp: 1240, weight: 27 },
  { id: '33410', name: 'Cashew Jumbo W180', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Cashew', barcode: 'DG100014', hsn: '8013220', unit: 'Kilogram', size: 'Loose', mrp: 1620, weight: 18 },
  { id: '35278', name: 'Pista California', category: 'Island', brand: 'Uni Nuts India LLP', subCategory: 'Pista', barcode: 'DG100007', hsn: '8025100', unit: 'Kilogram', size: 'Loose', mrp: 2140, weight: 23 },
  { id: '36421', name: 'Pancharattan', category: 'Island', brand: 'Uni Nuts India LLP', subCategory: 'Mixed Nuts', barcode: 'DG100163', hsn: '8029000', unit: 'Kilogram', size: 'Loose', mrp: 1640, weight: 18 },
  { id: '35279', name: 'Pista Akbari', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Pista', barcode: 'DG100008', hsn: '8025100', unit: 'Kilogram', size: 'Loose', mrp: 2340, weight: 19 },
  { id: '35280', name: 'Pista Plain (Pista Kernel)', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Pista', barcode: 'DG100009', hsn: '8025100', unit: 'Kilogram', size: 'Loose', mrp: 3200, weight: 13 },
  { id: '35304', name: 'Raisins Indian', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Raisins', barcode: 'DG100018', hsn: '8062010', unit: 'Kilogram', size: 'Loose', mrp: 640, weight: 21 },
  { id: '35305', name: 'Raisins Afghan Special (Nr)', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Raisins', barcode: 'DG100019', hsn: '8062010', unit: 'Kilogram', size: 'Loose', mrp: 1050, weight: 16 },
  { id: '35306', name: 'Raisins Afghan Long', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Raisins', barcode: 'DG100032', hsn: '8062010', unit: 'Kilogram', size: 'Loose', mrp: 850, weight: 12 },
  { id: '35308', name: 'Munakka', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Raisins', barcode: 'DG100021', hsn: '8025200', unit: 'Kilogram', size: 'Loose', mrp: 950, weight: 10 },
  { id: '36279', name: 'Walnut Kernel (snow White)', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Walnut', barcode: 'DG100015', hsn: '8023200', unit: 'Kilogram', size: 'Loose', mrp: 2300, weight: 25 },
  { id: '34725', name: 'Medjool Dates', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Dates', barcode: 'DG100026', hsn: '8041020', unit: 'Kilogram', size: 'Loose', mrp: 1900, weight: 19 },
  { id: '34729', name: 'Ajwa Dates', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Dates', barcode: 'DG100088', hsn: '8041020', unit: 'Kilogram', size: 'Loose', mrp: 1850, weight: 14 },
  { id: '32533', name: 'Anjeer Premium', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Anjeer', barcode: 'DG100037', hsn: '8042000', unit: 'Kilogram', size: 'Loose', mrp: 2200, weight: 17 },
  { id: '37164', name: 'Anjeer Super Premium', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Anjeer', barcode: 'DG100038', hsn: '8042030', unit: 'Kilogram', size: 'Loose', mrp: 2600, weight: 15 },
  { id: '34380', name: 'Makhana Premium', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Makhana', barcode: 'DG100156', hsn: '8013100', unit: 'Kilogram', size: 'Loose', mrp: 1960, weight: 20 },
  { id: '35156', name: 'Macadamia Nuts', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Nuts', barcode: 'DG100063', hsn: '20081920', unit: 'Kilogram', size: 'Loose', mrp: 3800, weight: 9 },
  { id: '35321', name: 'Chia Seeds', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Seeds', barcode: 'DG100036', hsn: '12119032', unit: 'Kilogram', size: 'Loose', mrp: 780, weight: 14 },
  { id: '35322', name: 'Pumpkin Seed', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Seeds', barcode: 'DG100037', hsn: '20081990', unit: 'Kilogram', size: 'Loose', mrp: 880, weight: 15 },
  { id: '35323', name: 'Sunflower Seed', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Seeds', barcode: 'DG100038', hsn: '12060090', unit: 'Kilogram', size: 'Loose', mrp: 680, weight: 12 },
  { id: '35317', name: 'Flax Seed Roasted & Salted', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Seeds', barcode: 'DG100042', hsn: '12040090', unit: 'Kilogram', size: 'Loose', mrp: 380, weight: 10 },
  { id: '35141', name: 'Muesli Classic', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Muesli', barcode: 'DG100125', hsn: '19049000', unit: 'Kilogram', size: 'Loose', mrp: 1140, weight: 11 },
  { id: '36333', name: 'Protein Beans Mix', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Muesli', barcode: 'DG100203', hsn: '21069099', unit: 'Kilogram', size: 'Loose', mrp: 1040, weight: 9 },
  { id: '32538', name: 'Apricot Bold (Apricot Dry)', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Fruits', barcode: 'DG100022', hsn: '8131000', unit: 'Kilogram', size: 'Loose', mrp: 1050, weight: 11 },
  { id: '36332', name: 'Mango Bar Candy', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Fruits', barcode: 'DG100202', hsn: '20079910', unit: 'Kilogram', size: 'Loose', mrp: 670, weight: 10 },
  { id: '35857', name: 'Cardamom Green 8mm', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Spices', barcode: 'DG100044', hsn: '9083110', unit: 'Kilogram', size: 'Loose', mrp: 5600, weight: 8 },
  { id: '32528', name: 'Amla Whole Honey', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Amla', barcode: 'DG100087', hsn: '14049090', unit: 'Kilogram', size: 'Loose', mrp: 500, weight: 9 },
  { id: '34308', name: 'Home Made Choco Truffle', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Island Chocolates', barcode: 'DG100054', hsn: '18061000', unit: 'Kilogram', size: 'Loose', mrp: 940, weight: 11 },
  { id: '37999', name: 'Box 11', category: 'Gifting', brand: 'Uni Nutz India LLP', subCategory: 'Cardboard Box', barcode: '501370', hsn: '48191010', unit: 'Piece', size: 'Medium', mrp: 330, weight: 15 },
  { id: '38002', name: 'Box 14', category: 'Gifting', brand: 'Uni Nutz India LLP', subCategory: 'Cardboard Box', barcode: '501353', hsn: '48191010', unit: 'Piece', size: 'Large', mrp: 1090, weight: 11 },
  { id: '38015', name: 'Festive Royale Gift Tray', category: 'Gifting', brand: 'Uni Nutz India LLP', subCategory: 'Cardboard Box', barcode: '501412', hsn: '48191010', unit: 'Piece', size: 'XL', mrp: 790, weight: 9 },
  { id: '38019', name: 'Gold Ribbon Potli Bag', category: 'Gifting', brand: 'Uni Nutz India LLP', subCategory: 'Gift Pouches', barcode: '501440', hsn: '42022210', unit: 'Piece', size: 'Small', mrp: 180, weight: 7 },
  { id: '33796', name: 'Raffaello T3', category: 'Imported Chocolates', brand: 'Raffaello', subCategory: 'Chocolate Pouch Imported', barcode: '80052487', hsn: '18069010', unit: 'Piece', size: '30g', mrp: 150, weight: 16 },
  { id: '33782', name: 'KitKat Chunky Caramel 40g', category: 'Imported Chocolates', brand: 'Kit Kat', subCategory: 'Chocolate Bar Imported', barcode: '3800020401231, 6294003588274', hsn: '18063100', unit: 'Piece', size: '40g', mrp: 130, weight: 15 },
  { id: '33802', name: 'KitKat 2 Finger Plain', category: 'Imported Chocolates', brand: 'Kit Kat', subCategory: 'Chocolate Bar Imported', barcode: '36137370, 36202364', hsn: '170490', unit: 'Piece', size: '20g', mrp: 50, weight: 14 },
  { id: '33286', name: 'Jelly Stick Assorted', category: 'Imported Chocolates', brand: 'Jolly', subCategory: 'Candy', barcode: '200130', hsn: '17049020', unit: 'Piece', size: '25g', mrp: 25, weight: 13 },
  { id: '34490', name: 'Honey Dukes 100 Gms Roasted Peanut', category: 'Imported Chocolates', brand: 'Honey Dukes', subCategory: 'Chocolate Tins', barcode: '8.30602E+12', hsn: '18062000', unit: 'Piece', size: '100g', mrp: 120, weight: 9 },
  { id: '33910', name: 'Ferrero Rocher T16', category: 'Imported Chocolates', brand: 'Ferrero', subCategory: 'Chocolate Box Imported', barcode: '8000500003787', hsn: '18069010', unit: 'Piece', size: '200g', mrp: 549, weight: 18 },
  { id: '33925', name: 'Lindt Excellence 70% Dark 100g', category: 'Imported Chocolates', brand: 'Lindt', subCategory: 'Chocolate Bar Imported', barcode: '3046920028004', hsn: '18063200', unit: 'Piece', size: '100g', mrp: 450, weight: 13 },
  { id: '33940', name: 'Toblerone Milk Honey 100g', category: 'Imported Chocolates', brand: 'Toblerone', subCategory: 'Chocolate Bar Imported', barcode: '7614500010013', hsn: '18063100', unit: 'Piece', size: '100g', mrp: 260, weight: 14 },
  { id: '34364', name: 'Masshow Heart Bite', category: 'Rack / Other', brand: 'Desi Pop', subCategory: 'Lollypop', barcode: '8939113481838, 89080057866230', hsn: '18061000', unit: 'Piece', size: '18g', mrp: 25, weight: 12 },
  { id: '34755', name: 'Desi Popz', category: 'Rack / Other', brand: 'Desi Pop', subCategory: 'Desi Pop', barcode: '8.30611E+12', hsn: '210690', unit: 'Piece', size: '10g', mrp: 5, weight: 14 },
  { id: '35517', name: 'Tong Garden 140G Salted Pistachios (Pouch)', category: 'Rack / Other', brand: 'Tong Garden', subCategory: 'Snacks', barcode: '8850291218185', hsn: '20081990', unit: 'Piece', size: '140g', mrp: 420, weight: 11 },
  { id: '34832', name: 'Cow Ghee 200G', category: 'Rack / Other', brand: 'Village', subCategory: 'Ghee', barcode: '31544881001', hsn: '4059020', unit: 'Piece', size: '200g', mrp: 235, weight: 9 },
  { id: '37056', name: 'Al Shifa Honey 750 Gms', category: 'Rack / Other', brand: 'Al Shifa', subCategory: 'Honey Imported', barcode: '6.28107E+12', hsn: '4090000', unit: 'Piece', size: '750g', mrp: 1550, weight: 10 },
  { id: '35312', name: 'Dfh Kashmiri Saffron 1g', category: 'Rack / Other', brand: 'Uni Nutz India LLP', subCategory: 'Saffron', barcode: '500445', hsn: '91020', unit: 'Piece', size: '1g', mrp: 440, weight: 8 },
  { id: '35601', name: 'Cranberry Whole Sliced', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Berries', barcode: 'DG100210', hsn: '8134090', unit: 'Kilogram', size: 'Loose', mrp: 1420, weight: 12 },
  { id: '35602', name: 'Blueberry Dried Premium', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Berries', barcode: 'DG100211', hsn: '8134090', unit: 'Kilogram', size: 'Loose', mrp: 2950, weight: 8 },
  { id: '35615', name: 'Hazelnut Roasted Blanched', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Nuts', barcode: 'DG100220', hsn: '8022200', unit: 'Kilogram', size: 'Loose', mrp: 2450, weight: 7 },
  { id: '35622', name: 'Pecan Nuts Raw Halves', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Nuts', barcode: 'DG100224', hsn: '8029900', unit: 'Kilogram', size: 'Loose', mrp: 3100, weight: 6 },
  { id: '35630', name: 'Brazil Nuts Whole', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Nuts', barcode: 'DG100229', hsn: '8012200', unit: 'Kilogram', size: 'Loose', mrp: 2800, weight: 5 },
  { id: '35641', name: 'Peri Peri Roasted Cashew', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Cashew', barcode: 'DG100240', hsn: '20081910', unit: 'Kilogram', size: 'Loose', mrp: 1580, weight: 13 },
  { id: '35645', name: 'Smoked Salted Almonds', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Almonds', barcode: 'DG100244', hsn: '20081920', unit: 'Kilogram', size: 'Loose', mrp: 1490, weight: 12 },
  { id: '35650', name: 'Makhana Cheese & Herbs', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Makhana', barcode: 'DG100250', hsn: '20081990', unit: 'Kilogram', size: 'Loose', mrp: 2150, weight: 11 },
  { id: '35660', name: 'Black Pepper Kaju', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Cashew', barcode: 'DG100260', hsn: '20081910', unit: 'Kilogram', size: 'Loose', mrp: 1560, weight: 10 },
  { id: '35675', name: 'Kiwi Dehydrated Slice', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Fruits', barcode: 'DG100275', hsn: '8134090', unit: 'Kilogram', size: 'Loose', mrp: 980, weight: 6 },
  { id: '35680', name: 'Ginger Candy Sugar Coated', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Fruits', barcode: '', hsn: '20060000', unit: 'Kilogram', size: 'Loose', mrp: 620, weight: 4 },
  { id: '35690', name: 'Trail Mix Berry Blast', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Muesli', barcode: 'DG100290', hsn: '20081990', unit: 'Kilogram', size: 'Loose', mrp: 1380, weight: 9 },
  { id: '35705', name: 'Peanut Chikki Bites', category: 'Rack / Other', brand: 'Village', subCategory: 'Snacks', barcode: '', hsn: '17049090', unit: 'Piece', size: '150g', mrp: 95, weight: 3 },
  { id: '35712', name: 'Khakhra Methi Pack', category: 'Rack / Other', brand: 'Village', subCategory: 'Snacks', barcode: '8904123456111', hsn: '19059090', unit: 'Piece', size: '200g', mrp: 110, weight: 2 },
  { id: '35719', name: 'Rose Petal Gulkand 250g', category: 'Rack / Other', brand: 'Village', subCategory: 'Spices', barcode: '8904123456199', hsn: '20079990', unit: 'Piece', size: '250g', mrp: 185, weight: 2 },
  { id: '35725', name: 'Lotus Biscoff Spread 400g', category: 'Imported Chocolates', brand: 'Lotus', subCategory: 'Spreads', barcode: '5410126116953', hsn: '21069099', unit: 'Piece', size: '400g', mrp: 695, weight: 7 },
  { id: '35730', name: 'Nutella Hazelnut 350g', category: 'Imported Chocolates', brand: 'Ferrero', subCategory: 'Spreads', barcode: '8000500179864', hsn: '18069090', unit: 'Piece', size: '350g', mrp: 420, weight: 10 },
  { id: '35740', name: 'Davidoff Rich Aroma Coffee 100g', category: 'Rack / Other', brand: 'Davidoff', subCategory: 'Beverages', barcode: '4006067085321', hsn: '21011120', unit: 'Piece', size: '100g', mrp: 650, weight: 6 },
  { id: '35750', name: 'Matcha Green Tea Tin 50g', category: 'Rack / Other', brand: 'ZenLeaf', subCategory: 'Beverages', barcode: '', hsn: '9021020', unit: 'Piece', size: '50g', mrp: 890, weight: 2 },
  { id: '35760', name: 'Organic Jaggery Powder 500g', category: 'Rack / Other', brand: 'Village', subCategory: 'Spices', barcode: '8904123456760', hsn: '17011310', unit: 'Piece', size: '500g', mrp: 140, weight: 3 },
  { id: '35770', name: 'Sesame Til Chikki', category: 'Rack / Other', brand: 'Village', subCategory: 'Snacks', barcode: '8904123456770', hsn: '17049090', unit: 'Piece', size: '120g', mrp: 85, weight: 2 },
  { id: '35780', name: 'Cinnamon Ceylon Sticks 100g', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Spices', barcode: 'DG100380', hsn: '9061110', unit: 'Kilogram', size: 'Loose', mrp: 2400, weight: 2 },
  { id: '35790', name: 'Cloves Whole Zanzibar', category: 'Island', brand: 'Uni Nutz India LLP', subCategory: 'Spices', barcode: 'DG100390', hsn: '9071010', unit: 'Kilogram', size: 'Loose', mrp: 1850, weight: 2 },
];

const REGION_STORES: Array<{
  region: string;
  fileName: string;
  stores: Array<{ code: string; name: string; scale: number }>;
}> = [
  {
    region: 'Bangalore',
    fileName: 'Bangalore_PIO_Sep26.csv',
    stores: [
      { code: '81001', name: 'INDIRANAGAR 100FT', scale: 1.45 },
      { code: '81002', name: 'KORAMANGALA 4TH BLOCK', scale: 1.35 },
      { code: '81003', name: 'JAYANAGAR 4TH BLOCK', scale: 1.25 },
      { code: '81004', name: 'WHITEFIELD FORUM', scale: 1.3 },
      { code: '81005', name: 'HSR LAYOUT SECTOR 2', scale: 1.15 },
      { code: '81006', name: 'MALLESHWARAM 8TH CROSS', scale: 1.1 },
      { code: '81007', name: 'JP NAGAR 6TH PHASE', scale: 0.95 },
      { code: '81008', name: 'SADASHIVANAGAR', scale: 1.05 },
      { code: '81009', name: 'SARJAPUR ROAD', scale: 1.0 },
      { code: '81010', name: 'MARATHAHALLI BRIDGE', scale: 0.92 },
      { code: '81011', name: 'YELAHANKA NEW TOWN', scale: 0.85 },
      { code: '81012', name: 'BANASHANKARI 3RD STAGE', scale: 0.88 },
      { code: '81013', name: 'RAJAJINAGAR ORION', scale: 1.18 },
      { code: '81014', name: 'BELLANDUR CENTRAL', scale: 0.96 },
      { code: '81015', name: 'ELECTRONIC CITY PH1', scale: 0.82 },
      { code: '81016', name: 'HEBBAL ESTEEM', scale: 0.84 },
      { code: '81017', name: 'KALYAN NAGAR HRBR', scale: 0.94 },
      { code: '81018', name: 'BTM LAYOUT 2ND STAGE', scale: 0.78 },
      { code: '81019', name: 'FRAZER TOWN', scale: 0.86 },
      { code: '81020', name: 'RT NAGAR MAIN', scale: 0.74 },
      { code: '81021', name: 'BASAVANAGUDI DVG', scale: 0.91 },
      { code: '81022', name: 'VIJAYANAGAR CLUB RD', scale: 0.77 },
      { code: '81023', name: 'NEW BEL ROAD', scale: 0.9 },
      { code: '81024', name: 'SAHAKAR NAGAR', scale: 0.81 },
      { code: '81025', name: 'KANAKAPURA ROAD', scale: 0.76 },
      { code: '81026', name: 'HENNUR CROSS', scale: 0.72 },
      { code: '81027', name: 'BROOKFIELD AECS', scale: 0.87 },
      { code: '81028', name: 'DOMLUR FLYOVER', scale: 0.69 },
    ],
  },
  {
    region: 'Chennai / Coimbatore',
    fileName: 'Chennai_Coimbatore_PIO_Sep26.csv',
    stores: [
      { code: '82001', name: 'ANNA NAGAR 2ND AVE', scale: 1.38 },
      { code: '82002', name: 'T NAGAR USMAN RD', scale: 1.42 },
      { code: '82003', name: 'ADYAR GANDHI NAGAR', scale: 1.22 },
      { code: '82004', name: 'VELACHERY PHOENIX', scale: 1.28 },
      { code: '82005', name: 'NUNGAMBAKKAM HIGH RD', scale: 1.15 },
      { code: '82006', name: 'BESANT NAGAR BEACH', scale: 0.96 },
      { code: '82007', name: 'MYLAPORE LUZ CORNER', scale: 1.04 },
      { code: '82008', name: 'OMR THORAIPAKKAM', scale: 0.89 },
      { code: '82009', name: 'ALWARPET TTK RD', scale: 1.12 },
      { code: '82010', name: 'PORUR MOUNT POONAMALLEE', scale: 0.84 },
      { code: '82011', name: 'ASHOK NAGAR PILLAR', scale: 0.92 },
      { code: '82012', name: 'KILPAUK GARDEN', scale: 0.95 },
      { code: '82013', name: 'TAMBARAM WEST', scale: 0.78 },
      { code: '82014', name: 'PERUNGUDI OMR', scale: 0.82 },
      { code: '82015', name: 'RS PURAM COIMBATORE', scale: 1.26 },
      { code: '82016', name: 'RACE COURSE COIMBATORE', scale: 1.14 },
      { code: '82017', name: 'PEELAMEDU AVINASHI RD', scale: 1.02 },
      { code: '82018', name: 'SAIBABA COLONY CBE', scale: 0.88 },
      { code: '82019', name: 'GANDHIPURAM CROSS CUT', scale: 0.94 },
      { code: '82020', name: 'SARAVANAMPATTI CBE', scale: 0.76 },
      { code: '82021', name: 'VADAVALLI CBE', scale: 0.71 },
      { code: '82022', name: 'SHOLINGANALLUR', scale: 0.81 },
      { code: '83129', name: 'ECR ROAD', scale: 1.05 },
      { code: '82024', name: 'MOGAPPAIR EAST', scale: 0.75 },
      { code: '82025', name: 'CHROMPET GST RD', scale: 0.73 },
    ],
  },
  {
    region: 'Hyderabad',
    fileName: 'Hyderabad_PIO_Sep26.csv',
    stores: [
      { code: '84001', name: 'JUBILEE HILLS RD 36', scale: 1.48 },
      { code: '84002', name: 'BANJARA HILLS RD 12', scale: 1.36 },
      { code: '84003', name: 'GACHIBOWLI DLF', scale: 1.24 },
      { code: '84004', name: 'MADHAPUR HITECH', scale: 1.21 },
      { code: '84005', name: 'KONDAPUR AMB', scale: 1.18 },
      { code: '84006', name: 'KUKATPALLY KPHB', scale: 1.08 },
      { code: '84007', name: 'SECUNDERABAD SD RD', scale: 1.02 },
      { code: '84008', name: 'BEGUMPET LIFESTYLE', scale: 0.96 },
      { code: '84009', name: 'HIMAYATNAGAR MAIN', scale: 0.98 },
      { code: '84010', name: 'SOMAJIGUDA CIRCLE', scale: 0.92 },
      { code: '84011', name: 'MIYAPUR CROSS RD', scale: 0.84 },
      { code: '84012', name: 'MANIKONDA PUPPALGUDA', scale: 0.89 },
      { code: '84013', name: 'KOKAPET NEOPOLIS', scale: 0.94 },
      { code: '84014', name: 'SAINIKPURI AS RAO', scale: 0.86 },
      { code: '84015', name: 'LB NAGAR RING RD', scale: 0.79 },
      { code: '84016', name: 'DILSUKHNAGAR MAIN', scale: 0.83 },
      { code: '84017', name: 'KOMPALLY NH44', scale: 0.77 },
      { code: '84018', name: 'ATAPUR PILLAR 143', scale: 0.75 },
      { code: '84019', name: 'NALLAGANDLA BHEL', scale: 0.88 },
      { code: '84020', name: 'UPPAL STADIUM RD', scale: 0.74 },
      { code: '84021', name: 'TARNAKA CROSS', scale: 0.76 },
      { code: '84022', name: 'AMEERPET MAITRIVANAM', scale: 0.81 },
      { code: '84023', name: 'ABIDS GPO RD', scale: 0.85 },
      { code: '84024', name: 'CHANDANAGAR', scale: 0.72 },
      { code: '84025', name: 'PRAGATHI NAGAR', scale: 0.69 },
    ],
  },
  {
    region: 'North (Lucknow & NCR)',
    fileName: 'North_Lucknow_NCR_PIO_Sep26.csv',
    stores: [
      { code: '83195', name: 'AASHIYANA', scale: 1.34 },
      { code: '83196', name: 'GOMTI NAGAR PATRAKARPURAM', scale: 1.44 },
      { code: '83197', name: 'HAZRATGANJ CENTRAL', scale: 1.32 },
      { code: '83198', name: 'INDIRA NAGAR BHOOTNATH', scale: 1.12 },
      { code: '83199', name: 'ALIGANJ KAPOORTHALA', scale: 1.05 },
      { code: '83200', name: 'MAHANAGAR GOL MARKET', scale: 0.98 },
      { code: '83201', name: 'VIKAS NAGAR LUCKNOW', scale: 0.88 },
      { code: '83202', name: 'SOUTH EXTENSION DELHI', scale: 1.46 },
      { code: '83203', name: 'KHAN MARKET DELHI', scale: 1.52 },
      { code: '83204', name: 'DEFENCE COLONY DELHI', scale: 1.28 },
      { code: '83205', name: 'GK1 M BLOCK DELHI', scale: 1.31 },
      { code: '83206', name: 'VASANT VIHAR PRIYA', scale: 1.16 },
      { code: '83207', name: 'RAJOURI GARDEN MAIN', scale: 1.12 },
      { code: '83208', name: 'DWARKA SECTOR 12', scale: 0.95 },
      { code: '83209', name: 'ROHINI SECTOR 9', scale: 0.89 },
      { code: '83210', name: 'GURGAON GALLERIA DLF4', scale: 1.38 },
      { code: '83211', name: 'GURGAON GOLF COURSE RD', scale: 1.29 },
      { code: '83212', name: 'GURGAON SOHNA RD', scale: 0.94 },
      { code: '83213', name: 'NOIDA SECTOR 18', scale: 1.18 },
      { code: '83214', name: 'NOIDA SECTOR 104', scale: 1.02 },
      { code: '83215', name: 'INDIRAPURAM GHAZIABAD', scale: 0.91 },
      { code: '83216', name: 'FARIDABAD SECTOR 15', scale: 0.84 },
      { code: '83217', name: 'CHANDIGARH SECTOR 17', scale: 1.15 },
      { code: '83218', name: 'JAIPUR MALVIYA NAGAR', scale: 1.04 },
      { code: '83219', name: 'JAIPUR C SCHEME', scale: 1.08 },
      { code: '83220', name: 'KANPUR SWAROOP NAGAR', scale: 0.92 },
    ],
  },
];

const SAMPLE_HEADERS = [
  'Store ID',
  'Store Name',
  'Region',
  'Order ID',
  'Reference Order ID',
  'Invoice Number',
  'Product ID',
  'Order Sub ID',
  'Order Date',
  'Order Time',
  'Product',
  'Size',
  'Category',
  'Brand',
  'Sub Category',
  'Barcode',
  'Batch Variant ID',
  'HSN / SAC Code',
  'Quantity Ordered',
  'Unit',
  'Gross Sale',
  'Void Amount',
  'MRP',
  'Void Quantity',
  'Void Date',
  'Void Time',
  'Manufacturer ID',
  'Discount Total Value',
  'Discount Remarks',
  'Discount IDs',
  'Discount Names',
  'Payment Mode',
  'Bundle ID',
  'Bundle Name',
];

function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WEIGHTED_HOURS = [
  10, 10, 11, 11, 11, 11, 12, 12, 12, 12, 12, 13, 13, 13, 14, 14, 15, 15, 16, 16, 16, 17, 17, 17, 17,
  18, 18, 18, 18, 18, 18, 19, 19, 19, 19, 19, 19, 20, 20, 20, 20, 20, 21, 21, 21, 22,
];

const KG_QTY_OPTIONS = [0.1, 0.125, 0.15, 0.2, 0.25, 0.25, 0.25, 0.3, 0.5, 0.5, 0.5, 0.75, 1.0];
const PIECE_QTY_OPTIONS = [1, 1, 1, 1, 2, 2, 3, 4, 6];

export function enqueueSampleDatasetJob(): IngestJob {
  const job = jobManager.createJob('Multi-Region PIO Sample (4 Regions · 104 Stores)', 28_400_000);

  setImmediate(async () => {
    try {
      analyticsStore.reset();
      job.status = 'parsing';
      job.progressPct = 5;
      job.message = 'Generating realistic September 2026 PIO records across 104 stores...';

      const rng = createRng(20260901);
      const totalWeight = CATALOG.reduce((acc, item) => acc + item.weight, 0);
      const pickProduct = (): CatalogItem => {
        let r = rng() * totalWeight;
        for (const item of CATALOG) {
          r -= item.weight;
          if (r <= 0) return item;
        }
        return CATALOG[0];
      };

      const HAMPER_COMBO_IDS = ['32522', '33407', '35278', '35304', '37999'];
      const LUXURY_HAMPER_IDS = ['36279', '32525', '35279', '34725', '38002'];
      const SEEDS_COMBO_IDS = ['35321', '35322', '35323', '35317'];
      const CHOCO_COMBO_IDS = ['33796', '33782', '33802', '33910'];

      const byId = new Map(CATALOG.map((c) => [c.id, c]));
      let totalRows = 0;

      for (let rIdx = 0; rIdx < REGION_STORES.length; rIdx++) {
        const regConf = REGION_STORES[rIdx];
        const baselineHeaders = analyticsStore.getBaselineHeaders();
        const { normalizedHeaders, validation } = matchHeaders(SAMPLE_HEADERS, baselineHeaders);
        const builder = new SliceBuilder(regConf.fileName);

        let rowNum = 1;
        let invoiceSeq = 6800 + rIdx * 10000;

        for (const st of regConf.stores) {
          const ordersForStore = Math.round((85 + rng() * 45) * st.scale);

          for (let o = 0; o < ordersForStore; o++) {
            invoiceSeq += 1;
            let day = 1 + Math.floor(rng() * 30);
            if (rng() < 0.22) {
              const peakDays = [5, 6, 12, 13, 19, 20, 21, 26, 27];
              day = peakDays[Math.floor(rng() * peakDays.length)];
            }
            const orderDate = `2026-09-${String(day).padStart(2, '0')}`;
            const orderHour = WEIGHTED_HOURS[Math.floor(rng() * WEIGHTED_HOURS.length)];
            const orderId = `OR${24 + rIdx}-${st.code}-${invoiceSeq}`;

            const payRoll = rng();
            const paymentMode = payRoll < 0.56 ? 'UPI' : payRoll < 0.84 ? 'Cash' : 'Card';

            const basketRoll = rng();
            let chosenProducts: CatalogItem[] = [];
            let bundleName = '';

            if (basketRoll < 0.11) {
              const ids = rng() < 0.65 ? HAMPER_COMBO_IDS : LUXURY_HAMPER_IDS;
              chosenProducts = ids.map((id) => byId.get(id)!).filter(Boolean);
              bundleName = rng() < 0.72 ? 'Gift Hamper' : 'Festive Dry Fruit Box';
            } else if (basketRoll < 0.19) {
              chosenProducts = SEEDS_COMBO_IDS.slice(0, 2 + Math.floor(rng() * 3))
                .map((id) => byId.get(id)!)
                .filter(Boolean);
            } else if (basketRoll < 0.28) {
              chosenProducts = CHOCO_COMBO_IDS.slice(0, 2 + Math.floor(rng() * 2))
                .map((id) => byId.get(id)!)
                .filter(Boolean);
            } else {
              const lineCount =
                rng() < 0.26 ? 1 : rng() < 0.58 ? 2 : rng() < 0.82 ? 3 : rng() < 0.94 ? 4 : 5;
              const pickedSet = new Set<string>();
              for (let l = 0; l < lineCount; l++) {
                const prod = pickProduct();
                if (!pickedSet.has(prod.id)) {
                  pickedSet.add(prod.id);
                  chosenProducts.push(prod);
                }
              }
            }

            const discRoll = rng();
            const orderDiscountType =
              discRoll < 0.18 ? 'Loyalty' : discRoll < 0.30 ? 'Discount' : '';

            for (const prod of chosenProducts) {
              rowNum += 1;
              totalRows += 1;

              let qty =
                prod.unit === 'Kilogram'
                  ? KG_QTY_OPTIONS[Math.floor(rng() * KG_QTY_OPTIONS.length)]
                  : PIECE_QTY_OPTIONS[Math.floor(rng() * PIECE_QTY_OPTIONS.length)];

              let mrp = prod.mrp;
              if (prod.id === '35517' && rIdx === 3 && rng() < 0.15) {
                mrp = 510;
              }

              const grossSale = Number((mrp * qty).toFixed(2));
              let discount = 0;
              let discountType = orderDiscountType;

              if (orderDiscountType === 'Loyalty') {
                discount = Number((grossSale * (0.012 + rng() * 0.018)).toFixed(2));
              } else if (orderDiscountType === 'Discount') {
                discount = Number((grossSale * (0.06 + rng() * 0.11)).toFixed(2));
              }

              if (rng() < 0.004) {
                discount = Number((grossSale * (0.32 + rng() * 0.25)).toFixed(2));
                discountType = 'Manual Override';
              }

              const isVoid = rng() < 0.0045;
              const voidFlag = isVoid ? 1 : 0;
              const voidQty = isVoid ? qty : 0;
              const voidAmount = isVoid ? grossSale : 0;

              let unit: string = prod.unit;
              if (rng() < 0.0012) unit = '';
              if (!isVoid && rng() < 0.0008) qty = 0;
              if (rng() < 0.0006) mrp = 0;

              builder.addRow(
                {
                  storeCode: st.code,
                  storeName: st.name,
                  region: regConf.region,
                  orderId,
                  productId: prod.id,
                  orderDate,
                  orderHour,
                  productName: prod.name,
                  size: prod.size,
                  category: prod.category,
                  brand: prod.brand,
                  subCategory: prod.subCategory,
                  barcode: prod.barcode,
                  hsn: prod.hsn,
                  quantity: qty,
                  unit,
                  grossSale: Math.max(0, Number((grossSale - discount * 0.15).toFixed(2))),
                  mrp,
                  voidFlag,
                  voidQty,
                  voidAmount,
                  voidDate: isVoid ? orderDate : '',
                  discount,
                  discountType,
                  discountRemarks: discountType === 'Manual Override' ? 'Store Manager Override' : '',
                  paymentMode,
                  bundleId: bundleName ? '1' : '-1',
                  bundleName,
                },
                rowNum,
              );
            }
          }
        }

        const slice = builder.finalize({
          fileId: crypto.randomUUID(),
          fileSizeBytes: Math.round(rowNum * 235),
          sha256: crypto.createHash('sha256').update(`sample-${regConf.fileName}`).digest('hex'),
          isDuplicate: false,
          duplicateReason: null,
          schemaValidation: validation,
          normalizedHeaders,
          isSample: true,
        });

        analyticsStore.addSlice(slice);

        job.rowsProcessed = totalRows;
        job.progressPct = 20 + Math.round(((rIdx + 1) / REGION_STORES.length) * 75);
        job.message = `Indexed ${regConf.region} (${slice.summary.storeCount} stores, ${slice.summary.rowCount.toLocaleString()} lines)...`;
        await new Promise((r) => setImmediate(r));
      }

      job.status = 'completed';
      job.progressPct = 100;
      job.completedAt = new Date().toISOString();
      job.message = `Loaded 4 regional datasets (${totalRows.toLocaleString()} order lines across 104 stores)`;
    } catch (err) {
      job.status = 'failed';
      job.error = err instanceof Error ? err.message : 'Sample dataset generation failed';
      job.message = job.error;
    }
  });

  return job;
}
