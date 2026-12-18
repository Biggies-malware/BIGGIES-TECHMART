import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
const prisma=new PrismaClient();
try {
 const email=(process.env.ADMIN_EMAIL||'admin@example.com').toLowerCase();
 const password=process.env.ADMIN_PASSWORD;
 if(!password || password.length<12) throw new Error('Set ADMIN_PASSWORD to at least 12 characters in .env before seeding.');
 await prisma.user.upsert({where:{email},update:{name:process.env.ADMIN_NAME||'BIGGIES TECHMART Owner',passwordHash:await bcrypt.hash(password,12),role:'SUPER_ADMIN',isActive:true},create:{name:process.env.ADMIN_NAME||'BIGGIES TECHMART Owner',email,passwordHash:await bcrypt.hash(password,12),role:'SUPER_ADMIN'}});
 const products=[
  {sku:'SOL-INV-5K',name:'5kVA Hybrid Solar Inverter',category:'Solar Power Systems',price:550000,stock:8,description:'Hybrid inverter for home and small business power systems.'},
  {sku:'SOL-BAT-150',name:'150Ah Deep-Cycle Battery',category:'Solar Power Systems',price:280000,stock:12,description:'Deep-cycle battery. Confirm compatibility before purchase.'},
  {sku:'SOL-PNL-550',name:'550W Monocrystalline Panel',category:'Solar Power Systems',price:95000,stock:20,description:'High-output solar panel.'},
  {sku:'PHN-IP13-128',name:'iPhone 13 — 128GB',category:'Phones & Accessories',price:650000,stock:5,description:'Device condition and warranty to be confirmed for each listing.'},
  {sku:'PHN-IP14-128',name:'iPhone 14 — 128GB',category:'Phones & Accessories',price:820000,stock:4,description:'Device condition and warranty to be confirmed for each listing.'},
  {sku:'ACC-USB-C',name:'USB-C Fast Charger',category:'Phones & Accessories',price:18000,stock:25,description:'USB-C charging accessory.'},
  {sku:'SEC-CCTV-SOLAR',name:'Solar Wireless CCTV Camera Kit',category:'Solar CCTV & Security',price:185000,stock:8,description:'Solar-powered security camera kit. Confirm coverage and installation requirements.'},
  {sku:'CMP-LAPTOP-001',name:'Business Laptop',category:'Computers & Accessories',price:950000,stock:4,description:'Demo catalogue entry. Confirm model, processor, memory and warranty before sale.'},
  {sku:'GAD-EARBUD-001',name:'Wireless Earbuds',category:'Smart Gadgets',price:45000,stock:15,description:'Demo catalogue entry. Confirm brand and specifications before sale.'},
  {sku:'HOME-SPK-001',name:'Bluetooth Speaker',category:'Home & Lifestyle Electronics',price:65000,stock:10,description:'Demo catalogue entry. Confirm brand and specifications before sale.'}
 ];
 for(const p of products) await prisma.product.upsert({where:{sku:p.sku},update:{},create:p});
 console.log('Seed completed. Change the owner password after first login.');
} finally {await prisma.$disconnect();}
