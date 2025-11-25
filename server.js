// backend/server-with-telegram.js - UPDATED SERVER WITH BOT + CRYPTO VERIFICATION

const express = require('express');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const path = require('path');
const axios = require('axios');

dotenv.config();

// Import Telegram bot
const { bot, Verification, Payment, sendVerificationCode, verifyCode } = require('./telegram-bot');

const app = express();

// MIDDLEWARE
app.use(express.static('public'));
app.use(express.static(path.join(__dirname, '../frontend/public')));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// SESSION
app.use(session({
    secret: process.env.JWT_SECRET || 'aura-secret-key-default',
    resave: false,
    saveUninitialized: false,
    cookie: { 
        secure: false,
        httpOnly: true,
        maxAge: 24 * 60 * 60 * 1000 
    }
}));

// DATABASE CONNECTION
const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/auracorp';
mongoose.connect(mongoUri, {
    useNewUrlParser: true,
    useUnifiedTopology: true
}).then(() => {
    console.log('✅ MongoDB Connected');
}).catch(err => {
    console.error('❌ MongoDB Error:', err.message);
    process.exit(1);
});

// MODELS
const userSchema = new mongoose.Schema({
    email: { type: String, unique: true, required: true, lowercase: true },
    password: { type: String, required: true },
    role: { type: String, default: 'user', enum: ['user', 'admin'] },
    telegramId: String,
    createdAt: { type: Date, default: Date.now }
});

const productSchema = new mongoose.Schema({
    name: { type: String, required: true },
    description: String,
    price: { type: Number, required: true },
    icon: { type: String, default: '🔧' },
    category: { type: String, default: 'general' },
    createdAt: { type: Date, default: Date.now }
});

const orderSchema = new mongoose.Schema({
    userId: mongoose.Schema.Types.ObjectId,
    items: Array,
    totalPrice: Number,
    cryptoType: String,
    telegramId: String,
    txHash: String,
    status: { type: String, default: 'pending', enum: ['pending', 'confirmed', 'verified', 'delivered'] },
    verificationCode: String,
    codeVerified: { type: Boolean, default: false },
    paymentVerified: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now }
});

const User = mongoose.model('User', userSchema);
const Product = mongoose.model('Product', productSchema);
const Order = mongoose.model('Order', orderSchema);

// CRYPTO ADDRESSES
const cryptoAddresses = {
    'Bitcoin': 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
    'Ethereum': '0x742d35Cc6634C0532925a3b844Bc9e7595f28e0A',
    'Monero': '42LyKJk4mJ9WZf8TvDmZ6VJw5cKB5pZFB6WgG7H2Xvj3GVhAPQQ7bP4LBDpqZ2Za',
    'USDT': '0x742d35Cc6634C0532925a3b844Bc9e7595f28e0A'
};

// MIDDLEWARE - AUTH CHECK
const requireAuth = (req, res, next) => {
    if (!req.session.user) {
        return res.redirect('/login');
    }
    next();
};

const requireAdmin = (req, res, next) => {
    if (!req.session.user || req.session.user.role !== 'admin') {
        return res.status(403).send('❌ UNAUTHORIZED');
    }
    next();
};

// ROUTES - HOME
app.get('/', (req, res) => {
    res.render('home', { 
        user: req.session.user || null,
        title: 'AURA CORP x WSTORE'
    });
});

// ROUTES - AUTH
app.get('/login', (req, res) => {
    res.render('login', { title: 'LOGIN - AURA CORP', error: null });
});

app.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        const user = await User.findOne({ email: email.toLowerCase() });
        
        if (!user || !(await bcrypt.compare(password, user.password))) {
            return res.render('login', { title: 'LOGIN - AURA CORP', error: '❌ INVALID CREDENTIALS' });
        }
        
        req.session.user = {
            id: user._id,
            email: user.email,
            role: user.role,
            telegramId: user.telegramId
        };
        
        res.redirect(user.role === 'admin' ? '/admin' : '/store');
    } catch (err) {
        res.render('login', { title: 'LOGIN - AURA CORP', error: '❌ ERROR: ' + err.message });
    }
});

app.get('/signup', (req, res) => {
    res.render('signup', { title: 'SIGNUP - AURA CORP', error: null });
});

app.post('/signup', async (req, res) => {
    try {
        const { email, password, confirm } = req.body;
        
        if (password !== confirm) {
            return res.render('signup', { title: 'SIGNUP - AURA CORP', error: '❌ PASSWORDS DO NOT MATCH' });
        }
        
        let user = await User.findOne({ email: email.toLowerCase() });
        if (user) {
            return res.render('signup', { title: 'SIGNUP - AURA CORP', error: '❌ USER ALREADY EXISTS' });
        }
        
        const hashedPassword = await bcrypt.hash(password, 10);
        user = new User({
            email: email.toLowerCase(),
            password: hashedPassword,
            role: 'user'
        });
        
        await user.save();
        
        req.session.user = {
            id: user._id,
            email: user.email,
            role: user.role
        };
        
        res.redirect('/store');
    } catch (err) {
        res.render('signup', { title: 'SIGNUP - AURA CORP', error: '❌ ERROR: ' + err.message });
    }
});

app.get('/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/');
});

// ROUTES - STORE
app.get('/store', requireAuth, async (req, res) => {
    try {
        const products = await Product.find().sort({ createdAt: -1 });
        res.render('store', { user: req.session.user, products, title: 'ARSENAL - AURA CORP' });
    } catch (err) {
        res.status(500).send('❌ ERROR');
    }
});

// ROUTES - CART
app.get('/cart', requireAuth, (req, res) => {
    const cart = req.session.cart || [];
    const total = cart.reduce((sum, item) => sum + (item.price * (item.quantity || 1)), 0);
    res.render('cart', { user: req.session.user, cart, total, title: 'CART - AURA CORP' });
});

app.post('/cart/add', requireAuth, (req, res) => {
    const { productId, name, price } = req.body;
    if (!req.session.cart) req.session.cart = [];
    
    const existingItem = req.session.cart.find(item => item.productId === productId);
    if (existingItem) {
        existingItem.quantity = (existingItem.quantity || 1) + 1;
    } else {
        req.session.cart.push({ productId, name, price: parseFloat(price), quantity: 1 });
    }
    
    res.json({ success: true, cartCount: req.session.cart.length });
});

app.post('/cart/remove', requireAuth, (req, res) => {
    const { index } = req.body;
    if (req.session.cart && req.session.cart[index]) {
        req.session.cart.splice(index, 1);
    }
    res.json({ success: true });
});

// ROUTES - PAYMENT
app.get('/payment', requireAuth, (req, res) => {
    const cart = req.session.cart || [];
    if (cart.length === 0) return res.redirect('/cart');
    
    const total = cart.reduce((sum, item) => sum + (item.price * (item.quantity || 1)), 0);
    res.render('payment', { user: req.session.user, cart, total, cryptoAddresses, title: 'PAYMENT - AURA CORP' });
});

// PAYMENT VERIFICATION WITH TELEGRAM CODE
app.post('/payment/verify', requireAuth, async (req, res) => {
    try {
        const { crypto, telegramId, txHash } = req.body;
        const cart = req.session.cart || [];
        
        if (!crypto || !telegramId || !txHash) {
            return res.json({ success: false, message: '❌ ALL FIELDS REQUIRED' });
        }
        
        if (cart.length === 0) {
            return res.json({ success: false, message: '❌ CART EMPTY' });
        }
        
        const total = cart.reduce((sum, item) => sum + (item.price * (item.quantity || 1)), 0);
        
        // Create order with PENDING status
        const order = new Order({
            userId: req.session.user.id,
            items: cart,
            totalPrice: total,
            cryptoType: crypto,
            telegramId,
            txHash,
            status: 'pending',
            codeVerified: false,
            paymentVerified: false
        });
        
        await order.save();
        
        // Create payment record
        const payment = new Payment({
            orderId: order._id,
            crypto,
            amount: total,
            walletAddress: cryptoAddresses[crypto],
            txHash,
            status: 'pending'
        });
        
        await payment.save();
        
        // Send verification code to Telegram
        const codeResult = await sendVerificationCode(telegramId, order._id);
        
        if (!codeResult.success) {
            return res.json({ 
                success: false, 
                message: '❌ ' + codeResult.message,
                orderId: order._id 
            });
        }
        
        // Clear cart
        req.session.cart = [];
        
        res.json({ 
            success: true, 
            message: '✅ VERIFICATION CODE SENT TO TELEGRAM',
            orderId: order._id,
            nextStep: 'Go to Telegram and enter the code'
        });
    } catch (err) {
        console.error('❌ Payment Error:', err);
        res.json({ success: false, message: '❌ ERROR: ' + err.message });
    }
});

// VERIFY TELEGRAM CODE ENDPOINT
app.post('/verify-code', requireAuth, async (req, res) => {
    try {
        const { orderId, code } = req.body;
        
        if (!orderId || !code) {
            return res.json({ success: false, message: '❌ CODE REQUIRED' });
        }
        
        const result = await verifyCode(req.session.user.id, code);
        
        if (result.success) {
            // Update order status
            await Order.findByIdAndUpdate(orderId, {
                codeVerified: true,
                status: 'confirmed'
            });
            
            res.json({ 
                success: true, 
                message: '✅ CODE VERIFIED - ORDER CONFIRMED',
                orderId 
            });
        } else {
            res.json({ success: false, message: result.message });
        }
    } catch (err) {
        res.json({ success: false, message: '❌ ERROR: ' + err.message });
    }
});

// CHECK CRYPTO PAYMENT STATUS
app.post('/api/check-payment', requireAuth, async (req, res) => {
    try {
        const { orderId, txHash, crypto } = req.body;
        
        // This would integrate with blockchain APIs
        // For now, we'll simulate the check
        
        const payment = await Payment.findOne({ orderId, txHash });
        
        if (!payment) {
            return res.json({ 
                success: false, 
                message: '❌ PAYMENT NOT FOUND',
                status: 'pending'
            });
        }
        
        // In production, you'd check:
        // - Bitcoin: blockchain.info API
        // - Ethereum: etherscan.io API
        // - Monero: monero-blockchain API
        
        res.json({
            success: true,
            status: payment.status,
            confirmations: payment.confirmations,
            verified: payment.status === 'verified'
        });
    } catch (err) {
        res.json({ success: false, message: '❌ ERROR: ' + err.message });
    }
});

// ROUTES - ORDERS
app.get('/orders', requireAuth, async (req, res) => {
    try {
        const orders = await Order.find({ userId: req.session.user.id }).sort({ createdAt: -1 });
        res.render('orders', { user: req.session.user, orders, title: 'ORDERS - AURA CORP' });
    } catch (err) {
        res.status(500).send('❌ ERROR');
    }
});

// ROUTES - ADMIN
app.get('/admin', requireAdmin, async (req, res) => {
    try {
        const products = await Product.find();
        const orders = await Order.find().sort({ createdAt: -1 });
        const totalRevenue = orders.reduce((sum, order) => sum + order.totalPrice, 0);
        
        res.render('admin', { 
            user: req.session.user,
            products,
            orders,
            stats: {
                totalOrders: orders.length,
                totalRevenue: totalRevenue.toFixed(2),
                totalProducts: products.length,
                pendingVerification: orders.filter(o => !o.codeVerified).length,
                verifiedOrders: orders.filter(o => o.codeVerified).length
            },
            title: 'ADMIN - AURA CORP'
        });
    } catch (err) {
        res.status(500).send('❌ ERROR');
    }
});

// ADMIN - PRODUCTS
app.post('/admin/product/add', requireAdmin, async (req, res) => {
    try {
        const { name, price, icon, category, description } = req.body;
        const product = new Product({
            name,
            price: parseFloat(price),
            icon: icon || '🔧',
            category: category || 'general',
            description: description || ''
        });
        await product.save();
        res.json({ success: true, message: '✅ TOOL ADDED', product });
    } catch (err) {
        res.json({ success: false, message: '❌ ERROR: ' + err.message });
    }
});

app.post('/admin/product/edit/:id', requireAdmin, async (req, res) => {
    try {
        const { name, price, icon, category, description } = req.body;
        const product = await Product.findByIdAndUpdate(
            req.params.id,
            { name, price: parseFloat(price), icon, category, description },
            { new: true }
        );
        res.json({ success: true, message: '✅ TOOL UPDATED', product });
    } catch (err) {
        res.json({ success: false, message: '❌ ERROR: ' + err.message });
    }
});

app.post('/admin/product/delete/:id', requireAdmin, async (req, res) => {
    try {
        await Product.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: '✅ TOOL DELETED' });
    } catch (err) {
        res.json({ success: false, message: '❌ ERROR: ' + err.message });
    }
});

// API ROUTES
app.get('/api/products', async (req, res) => {
    try {
        const products = await Product.find().sort({ createdAt: -1 });
        res.json(products);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/orders/:userId', requireAuth, async (req, res) => {
    try {
        const orders = await Order.find({ userId: req.params.userId });
        res.json(orders);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
// ROUTES - HOME
app.get('/', (req, res) => {
    res.render('home', { 
        user: req.session.user || null,
        cart: req.session.cart || [], // Add cart
        title: 'AURA CORP x WSTORE'
    });
});

// ROUTES - ORDERS
app.get('/orders', requireAuth, async (req, res) => {
    try {
        const orders = await Order.find({ userId: req.session.user.id }).sort({ createdAt: -1 });
        res.render('orders', { 
            user: req.session.user, 
            orders, 
            cart: req.session.cart || [], // Add cart
            title: 'ORDERS - AURA CORP' 
        });
    } catch (err) {
        res.status(500).send('❌ ERROR');
    }
});

// ROUTES - ADMIN
app.get('/admin', requireAdmin, async (req, res) => {
    try {
        const products = await Product.find();
        const orders = await Order.find().sort({ createdAt: -1 });
        const totalRevenue = orders.reduce((sum, order) => sum + order.totalPrice, 0);
        
        res.render('admin', { 
            user: req.session.user,
            products,
            orders,
            cart: req.session.cart || [], // Add cart
            stats: {
                totalOrders: orders.length,
                totalRevenue: totalRevenue.toFixed(2),
                totalProducts: products.length,
                pendingVerification: orders.filter(o => !o.codeVerified).length,
                verifiedOrders: orders.filter(o => o.codeVerified).length
            },
            title: 'ADMIN - AURA CORP'
        });
    } catch (err) {
        res.status(500).send('❌ ERROR');
    }
});
// START SERVER
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`
╔════════════════════════════════════════╗
║   🔥 AURA CORP x WSTORE 🔥           ║
║   Server running on port ${PORT}       ║
║   http://localhost:${PORT}            ║
║   🤖 Telegram Bot Active              ║
║   📊 Payment Verification Active      ║
╚════════════════════════════════════════╝
    `);
});
