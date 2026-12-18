
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';

const prisma = new PrismaClient();
const app = express();
const PORT = Number(process.env.PORT || 4000);
const uploadDir = path.resolve('uploads');

fs.mkdirSync(uploadDir, { recursive: true });

// ========================================
// UPLOADS
// ========================================

app.use('/uploads', express.static(uploadDir, {
  maxAge: '7d'
}));

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      const extensions = {
        'image/jpeg': '.jpg',
        'image/png': '.png',
        'image/webp': '.webp'
      };

      cb(null, `${randomUUID()}${extensions[file.mimetype]}`);
    }
  }),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1
  },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];

    if (!allowed.includes(file.mimetype)) {
      return cb(new Error('Only JPG, PNG or WebP images are allowed.'));
    }

    cb(null, true);
  }
});

// ========================================
// SECURITY AND CONFIGURATION
// ========================================

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters.');
}

const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map(x => x.trim())
  .filter(Boolean);

app.use(helmet());

app.use(cors({
  origin(origin, cb) {
    if (!origin || allowedOrigins.includes(origin)) {
      return cb(null, true);
    }

    cb(new Error('Origin not allowed by CORS'));
  },
  credentials: true
}));

app.use(express.json({ limit: '1mb' }));

app.use('/api/auth', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false
}));

app.use('/api/orders', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false
}));

// ========================================
// HEALTH CHECK
// ========================================

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'BIGGIES TECHMART API'
  });
});

// ========================================
// ROLES AND PERMISSIONS
// ========================================

const roles = {
  SUPER_ADMIN: ['*'],
  ORDER_MANAGER: ['orders:read', 'orders:update', 'customers:read'],
  INVENTORY_MANAGER: ['products:read', 'products:write', 'inventory:write'],
  CUSTOMER_SUPPORT: ['orders:read', 'customers:read'],
  REPORT_MANAGER: ['reports:read']
};

function auth(req, res, next) {
  const token = (req.headers.authorization || '')
    .replace(/^Bearer\s+/i, '');

  try {
    if (!token) throw new Error();

    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({
      error: 'Authentication required'
    });
  }
}

function permit(permission) {
  return (req, res, next) => {
    const permissions = roles[req.user?.role] || [];

    if (permissions.includes('*') || permissions.includes(permission)) {
      return next();
    }

    return res.status(403).json({
      error: 'Insufficient permission'
    });
  };
}

async function audit(userId, action, entity, entityId, metadata = {}) {
  await prisma.auditLog.create({
    data: {
      userId,
      action,
      entity,
      entityId,
      metadata
    }
  });
}

// ========================================
// PAYSTACK HELPERS
// ========================================

function getPaystackSecret() {
  const secret = process.env.PAYSTACK_SECRET_KEY;

  if (!secret || !secret.startsWith('sk_test_') && !secret.startsWith('sk_live_')) {
    throw new Error('PAYSTACK_SECRET_KEY is missing or invalid.');
  }

  return secret;
}

async function paystackRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${getPaystackSecret()}`,
      'Content-Type': 'application/json',
      ...options.headers
    },
    signal: AbortSignal.timeout(20000)
  });

  const result = await response.json().catch(() => null);

  if (!response.ok || !result?.status) {
    throw new Error(
      result?.message || 'Unable to communicate with Paystack.'
    );
  }

  return result.data;
}

async function initializePaystackPayment(order) {
  const reference = order.paymentReference;

  return paystackRequest(
    'https://api.paystack.co/transaction/initialize',
    {
      method: 'POST',
      body: JSON.stringify({
        email: order.customer.email,
        amount: order.total * 100,
        currency: 'NGN',
        reference,
        metadata: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          custom_fields: [
            {
              display_name: 'Order Number',
              variable_name: 'order_number',
              value: order.orderNumber
            }
          ]
        }
      })
    }
  );
}

async function verifyPaystackPayment(reference) {
  return paystackRequest(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`
  );
}

// ========================================
// STOCK RESERVATION HELPERS
// ========================================

async function releaseOrderStock(orderId, reference) {
  return prisma.$transaction(async tx => {
    const changed = await tx.order.updateMany({
      where: {
        id: orderId,
        paymentReference: reference,
        paymentStatus: 'PENDING'
      },
      data: {
        paymentStatus: 'FAILED',
        status: 'CANCELLED'
      }
    });

    if (changed.count !== 1) {
      return false;
    }

    const items = await tx.orderItem.findMany({
      where: { orderId }
    });

    for (const item of items) {
      await tx.product.update({
        where: { id: item.productId },
        data: {
          stock: { increment: item.quantity }
        }
      });
    }

    return true;
  });
}

async function markOrderPaid(orderId, reference) {
  const changed = await prisma.order.updateMany({
    where: {
      id: orderId,
      paymentReference: reference,
      paymentStatus: 'PENDING'
    },
    data: {
      paymentStatus: 'PAID',
      status: 'CONFIRMED'
    }
  });

  if (changed.count === 1) {
    return true;
  }

  const existing = await prisma.order.findUnique({
    where: { id: orderId },
    select: { paymentStatus: true }
  });

  return existing?.paymentStatus === 'PAID';
}

// ========================================
// VERIFY AND PROCESS PAYMENT
// ========================================

async function processPaymentVerification(reference) {
  const order = await prisma.order.findUnique({
    where: { paymentReference: reference },
    include: { customer: true }
  });

  if (!order) {
    return {
      found: false,
      paymentStatus: 'NOT_FOUND'
    };
  }

  if (order.paymentStatus === 'PAID') {
    return {
      found: true,
      paymentStatus: 'PAID',
      orderNumber: order.orderNumber
    };
  }

  if (order.paymentStatus !== 'PENDING') {
    return {
      found: true,
      paymentStatus: order.paymentStatus,
      orderNumber: order.orderNumber
    };
  }

  const payment = await verifyPaystackPayment(reference);

  const correctReference = payment.reference === reference;
  const correctAmount = Number(payment.amount) === order.total * 100;
  const correctCurrency = payment.currency === 'NGN';

  if (!correctReference || !correctAmount || !correctCurrency) {
    console.error('Paystack verification mismatch:', {
      orderNumber: order.orderNumber,
      correctReference,
      correctAmount,
      correctCurrency
    });

    return {
      found: true,
      paymentStatus: 'PENDING',
      message: 'Payment is being checked. Please contact support if this continues.'
    };
  }

  if (payment.status === 'success') {
    const paid = await markOrderPaid(order.id, reference);

    return {
      found: true,
      paymentStatus: paid ? 'PAID' : 'PENDING',
      orderNumber: order.orderNumber
    };
  }

  if (['failed', 'abandoned'].includes(payment.status)) {
    await releaseOrderStock(order.id, reference);

    return {
      found: true,
      paymentStatus: 'FAILED',
      orderNumber: order.orderNumber
    };
  }

  return {
    found: true,
    paymentStatus: 'PENDING',
    orderNumber: order.orderNumber
  };
}

// ========================================
// EXPIRED PAYMENT RESERVATIONS
// ========================================

let reservationCheckRunning = false;

async function checkExpiredReservations() {
  if (reservationCheckRunning) return;

  reservationCheckRunning = true;

  try {
    const expiredOrders = await prisma.order.findMany({
      where: {
        paymentStatus: 'PENDING',
        reservationExpiresAt: {
          lte: new Date()
        },
        paymentReference: {
          not: null
        }
      },
      select: {
        id: true,
        paymentReference: true
      },
      take: 30
    });

    for (const order of expiredOrders) {
      try {
        const result = await processPaymentVerification(
          order.paymentReference
        );

        console.log(
          `Reservation check ${order.id}: ${result.paymentStatus}`
        );
      } catch (error) {
        console.error(
          `Reservation verification failed for ${order.id}:`,
          error.message
        );
      }
    }
  } catch (error) {
    console.error('Reservation cleanup error:', error);
  } finally {
    reservationCheckRunning = false;
  }
}

// ========================================
// PRODUCT VALIDATION
// ========================================

const productSchema = z.object({
  sku: z.string().optional().nullable(),
  name: z.string().min(2),
  description: z.string().optional(),
  category: z.string().min(2),
  price: z.number().int().nonnegative(),
  stock: z.number().int().nonnegative(),
  imageUrl: z.string().url().optional().nullable(),
  isActive: z.boolean().optional()
});

// ========================================
// AUTHENTICATION
// ========================================

app.post('/api/auth/login', async (req, res) => {
  const parsed = z.object({
    email: z.string().email(),
    password: z.string().min(8)
  }).safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Enter a valid email and password.'
    });
  }

  const user = await prisma.user.findUnique({
    where: {
      email: parsed.data.email.toLowerCase()
    }
  });

  if (
    !user ||
    !user.isActive ||
    !(await bcrypt.compare(parsed.data.password, user.passwordHash))
  ) {
    return res.status(401).json({
      error: 'Invalid login details.'
    });
  }

  const token = jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role
    },
    process.env.JWT_SECRET,
    {
      expiresIn: process.env.JWT_EXPIRES_IN || '8h'
    }
  );

  await audit(user.id, 'LOGIN', 'User', user.id);

  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      profileImageUrl: user.profileImageUrl
    }
  });
});

app.get('/api/auth/me', auth, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user.sub },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      profileImageUrl: true
    }
  });

  if (!user?.isActive) {
    return res.status(401).json({
      error: 'Account disabled'
    });
  }

  res.json(user);
});

// ========================================
// PROFILE PICTURE UPLOADS
// ========================================

// Upload or replace the logged-in user's own profile picture.
app.post(
  '/api/auth/profile-picture',
  auth,
  upload.single('image'),
  async (req, res) => {
    if (!req.file) {
      return res.status(400).json({
        error: 'Please choose a profile picture.'
      });
    }

    try {
      const profileImageUrl =
        `${req.protocol}://${req.get('host')}/uploads/${req.file.filename}`;

      const user = await prisma.user.update({
        where: { id: req.user.sub },
        data: { profileImageUrl },
        select: {
          id: true,
          name: true,
          profileImageUrl: true
        }
      });

      res.json({
        message: 'Profile picture updated successfully.',
        user
      });

      // Audit separately so an audit failure does not invalidate the uploaded image.
      audit(req.user.sub, 'UPDATE_PROFILE_PICTURE', 'User', user.id)
        .catch(error => console.error('Profile picture audit error:', error));

    } catch (error) {
      fs.unlink(req.file.path, () => {});

      console.error('Profile picture upload error:', error);

      res.status(500).json({
        error: 'Could not save profile picture.'
      });
    }
  }
);

// Super Admin uploads or replaces another staff member's picture.
app.post(
  '/api/admin/staff/:id/profile-picture',
  auth,
  permit('staff:manage'),
  upload.single('image'),
  async (req, res) => {
    if (!req.file) {
      return res.status(400).json({
        error: 'Please choose a profile picture.'
      });
    }

    try {
      const profileImageUrl =
        `${req.protocol}://${req.get('host')}/uploads/${req.file.filename}`;

      const user = await prisma.user.update({
        where: { id: req.params.id },
        data: { profileImageUrl },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          profileImageUrl: true
        }
      });

      res.json({
        message: 'Staff profile picture updated successfully.',
        user
      });

      audit(req.user.sub, 'UPDATE_STAFF_PROFILE_PICTURE', 'User', user.id)
        .catch(error => console.error('Staff profile picture audit error:', error));

    } catch (error) {
      fs.unlink(req.file.path, () => {});

      console.error('Staff profile picture upload error:', error);

      res.status(500).json({
        error: 'Could not update staff profile picture.'
      });
    }
  }
);

// Existing product-image upload route.
app.post(
  '/api/admin/uploads',
  auth,
  permit('products:write'),
  upload.single('image'),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({
        error: 'Please choose a product image.'
      });
    }

    res.status(201).json({
      message: 'Image uploaded successfully.',
      imageUrl: `${req.protocol}://${req.get('host')}/uploads/${req.file.filename}`
    });
  }
);

// ========================================
// PRODUCTS
// ========================================

app.get('/api/products', async (req, res) => {
  const where = {
    isActive: true,
    ...(req.query.category
      ? { category: String(req.query.category) }
      : {})
  };

  const products = await prisma.product.findMany({
    where,
    orderBy: { createdAt: 'desc' }
  });

  res.json(products);
});

app.get('/api/products/:id', async (req, res) => {
  const product = await prisma.product.findFirst({
    where: {
      id: req.params.id,
      isActive: true
    }
  });

  if (!product) {
    return res.status(404).json({
      error: 'Product not found'
    });
  }

  res.json(product);
});

app.post('/api/admin/products', auth, permit('products:write'), async (req, res) => {
  const validation = productSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      error: 'Invalid product details',
      details: validation.error.flatten()
    });
  }

  try {
    const product = await prisma.product.create({
      data: validation.data
    });

    await audit(req.user.sub, 'CREATE', 'Product', product.id);

    res.status(201).json(product);
  } catch {
    res.status(409).json({
      error: 'Could not create product. Check whether the SKU is already used.'
    });
  }
});

app.patch('/api/admin/products/:id', auth, permit('products:write'), async (req, res) => {
  const validation = productSchema.partial().safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      error: 'Invalid product details'
    });
  }

  const product = await prisma.product.update({
    where: { id: req.params.id },
    data: validation.data
  });

  await audit(req.user.sub, 'UPDATE', 'Product', product.id, validation.data);

  res.json(product);
});

app.delete('/api/admin/products/:id', auth, permit('products:write'), async (req, res) => {
  const product = await prisma.product.update({
    where: { id: req.params.id },
    data: { isActive: false }
  });

  await audit(req.user.sub, 'ARCHIVE', 'Product', product.id);

  res.json({ ok: true });
});

// ========================================
// CUSTOMER ORDER AND PAYSTACK INITIALIZATION
// ========================================

const orderSchema = z.object({
  customer: z.object({
    name: z.string().min(2),
    email: z.string().email(),
    phone: z.string().min(7)
  }),
  deliveryAddress: z.string().min(8),
  notes: z.string().optional(),
  items: z.array(
    z.object({
      productId: z.string(),
      quantity: z.number().int().positive().max(50)
    })
  ).min(1)
});

app.post('/api/orders', async (req, res) => {
  const validation = orderSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      error: 'Please provide a valid name, email, phone, delivery address and order items.'
    });
  }

  if (!process.env.PAYSTACK_SECRET_KEY) {
    return res.status(503).json({
      error: 'Online payment is not configured yet.'
    });
  }

  let order;

  try {
    const quantities = new Map();

    for (const item of validation.data.items) {
      quantities.set(
        item.productId,
        (quantities.get(item.productId) || 0) + item.quantity
      );
    }

    const items = [...quantities.entries()].map(([productId, quantity]) => ({
      productId,
      quantity
    }));

    order = await prisma.$transaction(async tx => {
      const ids = items.map(item => item.productId);

      const products = await tx.product.findMany({
        where: {
          id: { in: ids },
          isActive: true
        }
      });

      if (products.length !== ids.length) {
        throw new Error('A selected product is unavailable.');
      }

      let subtotal = 0;
      const lines = [];

      for (const item of items) {
        const product = products.find(p => p.id === item.productId);

        if (!product) {
          throw new Error('A selected product is unavailable.');
        }

        if (product.stock < item.quantity) {
          throw new Error(`${product.name} does not have enough stock.`);
        }

        subtotal += product.price * item.quantity;

        lines.push({
          productId: product.id,
          productName: product.name,
          unitPrice: product.price,
          quantity: item.quantity,
          lineTotal: product.price * item.quantity
        });
      }

      for (const item of items) {
        const reserved = await tx.product.updateMany({
          where: {
            id: item.productId,
            isActive: true,
            stock: { gte: item.quantity }
          },
          data: {
            stock: { decrement: item.quantity }
          }
        });

        if (reserved.count !== 1) {
          throw new Error('A product has just sold out. Please refresh your cart.');
        }
      }

      const customer = await tx.customer.create({
        data: {
          name: validation.data.customer.name.trim(),
          email: validation.data.customer.email.toLowerCase().trim(),
          phone: validation.data.customer.phone.trim()
        }
      });

      const orderNumber =
        `BGT-${Date.now()}-${randomUUID().slice(0, 5).toUpperCase()}`;

      const paymentReference =
        `BGT-${Date.now()}-${randomUUID().replaceAll('-', '').slice(0, 12)}`;

      return tx.order.create({
        data: {
          orderNumber,
          paymentReference,
          reservationExpiresAt: new Date(Date.now() + 30 * 60 * 1000),
          customerId: customer.id,
          subtotal,
          deliveryFee: 0,
          total: subtotal,
          paymentStatus: 'PENDING',
          status: 'PENDING',
          deliveryAddress: validation.data.deliveryAddress.trim(),
          notes: validation.data.notes,
          items: {
            create: lines
          }
        },
        include: {
          customer: true,
          items: true
        }
      });
    });

    const payment = await initializePaystackPayment(order);

    if (!payment?.access_code || payment.reference !== order.paymentReference) {
      throw new Error('Paystack did not return a valid payment session.');
    }

    res.status(201).json({
      message: 'Order created. Continue to payment.',
      orderNumber: order.orderNumber,
      total: order.total,
      currency: 'NGN',
      accessCode: payment.access_code,
      reference: order.paymentReference
    });

  } catch (error) {
    console.error('Order/payment initialization error:', error);

    if (order?.id && order?.paymentReference) {
      try {
        await releaseOrderStock(order.id, order.paymentReference);
      } catch (releaseError) {
        console.error('Could not release reserved stock:', releaseError);
      }
    }

    res.status(400).json({
      error: error.message || 'Could not create your order or initialize payment.'
    });
  }
});

// ========================================
// VERIFY PAYSTACK PAYMENT
// ========================================

app.get('/api/payments/paystack/verify/:reference', async (req, res) => {
  const reference = String(req.params.reference || '');

  if (!/^[a-zA-Z0-9.= -]{5,100}$/.test(reference)) {
    return res.status(400).json({
      error: 'Invalid payment reference.'
    });
  }

  try {
    const result = await processPaymentVerification(reference);

    if (!result.found) {
      return res.status(404).json({
        error: 'Order not found.'
      });
    }

    res.json({
      orderNumber: result.orderNumber,
      paymentStatus: result.paymentStatus,
      message: result.message || undefined
    });

  } catch (error) {
    console.error('Payment verification error:', error);

    res.status(502).json({
      error: 'We could not verify your payment right now. Please try again.'
    });
  }
});

// ========================================
// ADMIN ORDERS
// ========================================

app.get('/api/admin/orders', auth, permit('orders:read'), async (_req, res) => {
  const orders = await prisma.order.findMany({
    include: {
      customer: true,
      items: true
    },
    orderBy: {
      createdAt: 'desc'
    }
  });

  res.json(orders);
});

app.patch('/api/admin/orders/:id', auth, permit('orders:update'), async (req, res) => {
  const validation = z.object({
    status: z.enum([
      'PENDING',
      'CONFIRMED',
      'PROCESSING',
      'SHIPPED',
      'DELIVERED',
      'CANCELLED'
    ])
  }).safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      error: 'Invalid order update. Payment status is controlled by payment verification.'
    });
  }

  const order = await prisma.order.update({
    where: { id: req.params.id },
    data: validation.data
  });

  await audit(req.user.sub, 'UPDATE', 'Order', order.id, validation.data);

  res.json(order);
});

// ========================================
// CSV REPORT
// ========================================

app.get('/api/admin/reports/orders.csv', auth, permit('reports:read'), async (_req, res) => {
  const orders = await prisma.order.findMany({
    include: {
      customer: true,
      items: true
    },
    orderBy: {
      createdAt: 'desc'
    }
  });

  const escapeCsv = value =>
    '"' + String(value ?? '').replaceAll('"', '""') + '"';

  const rows = [
    [
      'Order ID',
      'Customer name',
      'Phone',
      'Email',
      'Products',
      'Quantities',
      'Unit prices',
      'Subtotal',
      'Delivery fee',
      'Total',
      'Payment status',
      'Order status',
      'Delivery address',
      'Date'
    ],
    ...orders.map(order => [
      order.orderNumber,
      order.customer.name,
      order.customer.phone,
      order.customer.email,
      order.items.map(item => item.productName).join('; '),
      order.items.map(item => item.quantity).join('; '),
      order.items.map(item => item.unitPrice).join('; '),
      order.subtotal,
      order.deliveryFee,
      order.total,
      order.paymentStatus,
      order.status,
      order.deliveryAddress,
      order.createdAt.toISOString()
    ])
  ];

  res.type('text/csv')
    .attachment('biggies-techmart-orders.csv')
    .send(rows.map(row => row.map(escapeCsv).join(',')).join('\r\n'));
});

// ========================================
// STAFF MANAGEMENT
// ========================================

app.post('/api/admin/staff', auth, permit('staff:manage'), async (req, res) => {
  const validation = z.object({
    name: z.string().min(2),
    email: z.string().email(),
    password: z.string().min(12),
    role: z.enum([
      'SUPER_ADMIN',
      'ORDER_MANAGER',
      'INVENTORY_MANAGER',
      'CUSTOMER_SUPPORT',
      'REPORT_MANAGER'
    ])
  }).safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      error: 'Provide name, valid email, a password of at least 12 characters and role.'
    });
  }

  const user = await prisma.user.create({
    data: {
      name: validation.data.name,
      email: validation.data.email.toLowerCase(),
      passwordHash: await bcrypt.hash(validation.data.password, 12),
      role: validation.data.role
    }
  });

  await audit(req.user.sub, 'CREATE', 'User', user.id, {
    role: user.role
  });

  res.status(201).json({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role
  });
});

app.get('/api/admin/staff', auth, permit('staff:manage'), async (_req, res) => {
  const staff = await prisma.user.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      createdAt: true,
      profileImageUrl: true
    },
    orderBy: {
      createdAt: 'desc'
    }
  });

  res.json(staff);
});

app.patch('/api/admin/staff/:id/status', auth, permit('staff:manage'), async (req, res) => {
  if (req.params.id === req.user.sub) {
    return res.status(400).json({
      error: 'You cannot suspend your own active session.'
    });
  }

  const validation = z.object({
    isActive: z.boolean()
  }).safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      error: 'Invalid status'
    });
  }

  const user = await prisma.user.update({
    where: { id: req.params.id },
    data: {
      isActive: validation.data.isActive
    }
  });

  await audit(req.user.sub, 'CHANGE_STATUS', 'User', user.id, validation.data);

  res.json({
    id: user.id,
    isActive: user.isActive
  });
});

app.get('/api/admin/audit', auth, permit('staff:manage'), async (_req, res) => {
  const logs = await prisma.auditLog.findMany({
    include: {
      user: {
        select: {
          name: true,
          email: true
        }
      }
    },
    orderBy: {
      createdAt: 'desc'
    },
    take: 250
  });

  res.json(logs);
});

// ========================================
// ERROR HANDLER
// ========================================

app.use((err, _req, res, _next) => {
  console.error(err);

  const isUploadError =
    err instanceof multer.MulterError ||
    err.message?.includes('Only JPG, PNG or WebP');

  res.status(isUploadError ? 400 : 500).json({
    error: isUploadError
      ? err.message
      : 'Unexpected server error'
  });
});

// ========================================
// START SERVER
// ========================================

const server = app.listen(PORT, () => {
  console.log(`BIGGIES TECHMART API listening on http://localhost:${PORT}`);

  checkExpiredReservations();
  setInterval(checkExpiredReservations, 60 * 1000);
});

process.on('SIGTERM', async () => {
  server.close();
  await prisma.$disconnect();
});
