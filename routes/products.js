// backend/routes/products.js - COMPLETE PRODUCT MANAGEMENT

const express = require('express');
const router = express.Router();
const Product = require('../models/Product');
const { protect, admin } = require('../middleware/auth');

// GET ALL PRODUCTS
router.get('/', async (req, res) => {
    try {
        const products = await Product.find().sort({ createdAt: -1 });
        res.json(products);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// GET SINGLE PRODUCT
router.get('/:id', async (req, res) => {
    try {
        const product = await Product.findById(req.params.id);
        if (!product) return res.status(404).json({ error: 'Product not found' });
        res.json(product);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// CREATE PRODUCT (ADMIN ONLY)
router.post('/', protect, admin, async (req, res) => {
    try {
        const { name, price, description, category, icon } = req.body;
        
        if (!name || !price) {
            return res.status(400).json({ error: 'Name and price required' });
        }
        
        const product = new Product({
            name,
            price: parseFloat(price),
            description: description || 'Professional security tool',
            category: category || 'security',
            icon: icon || '🔧'
        });
        
        await product.save();
        res.status(201).json(product);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// UPDATE PRODUCT (ADMIN ONLY)
router.put('/:id', protect, admin, async (req, res) => {
    try {
        const { name, price, description, category, icon } = req.body;
        
        const product = await Product.findById(req.params.id);
        if (!product) return res.status(404).json({ error: 'Product not found' });
        
        if (name) product.name = name;
        if (price) product.price = parseFloat(price);
        if (description) product.description = description;
        if (category) product.category = category;
        if (icon) product.icon = icon;
        
        await product.save();
        res.json(product);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// DELETE PRODUCT (ADMIN ONLY)
router.delete('/:id', protect, admin, async (req, res) => {
    try {
        const product = await Product.findByIdAndDelete(req.params.id);
        if (!product) return res.status(404).json({ error: 'Product not found' });
        res.json({ message: 'Product deleted', product });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

module.exports = router;
