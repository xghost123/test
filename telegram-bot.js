// backend/telegram-bot.js - TELEGRAM BOT WITH CODE VERIFICATION

const TelegramBot = require('node-telegram-bot-api');
const mongoose = require('mongoose');
require('dotenv').config();

// Telegram bot token from .env
const token = process.env.TELEGRAM_BOT_TOKEN;
const bot = new TelegramBot(token, { polling: true });

// VERIFICATION CODE SCHEMA
const verificationSchema = new mongoose.Schema({
    telegramId: { type: String, required: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, required: true },
    code: { type: String, required: true, unique: true },
    attempts: { type: Number, default: 0, max: 5 },
    verified: { type: Boolean, default: false },
    expiresAt: { type: Date, default: () => new Date(Date.now() + 10 * 60 * 1000) }, // 10 minutes
    createdAt: { type: Date, default: Date.now }
});

verificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const Verification = mongoose.model('Verification', verificationSchema);

// PAYMENT SCHEMA (for crypto tracking)
const paymentSchema = new mongoose.Schema({
    orderId: { type: mongoose.Schema.Types.ObjectId, required: true },
    crypto: String,
    amount: Number,
    walletAddress: String,
    txHash: String,
    status: { type: String, enum: ['pending', 'confirmed', 'verified'], default: 'pending' },
    confirmations: { type: Number, default: 0 },
    verifiedAt: Date,
    createdAt: { type: Date, default: Date.now }
});

const Payment = mongoose.model('Payment', paymentSchema);

// HELPER FUNCTIONS
function generateCode() {
    return Math.random().toString(36).substring(2, 8).toUpperCase();
}

async function sendVerificationCode(telegramId, orderId) {
    try {
        const code = generateCode();
        
        const verification = new Verification({
            telegramId,
            orderId,
            code
        });
        
        await verification.save();
        
        const message = `
🔐 AURA CORP x WSTORE - CODE VERIFICATION

Order ID: #${orderId.toString().substring(0, 8)}

Your verification code:
🔑 ${code}

Enter this code to confirm your order.
This code expires in 10 minutes.

Reply with: /verify ${code}
        `;
        
        try {
            await bot.sendMessage(telegramId, message);
            console.log(`✅ Verification code sent to ${telegramId}`);
            return { success: true, message: 'Code sent to Telegram' };
        } catch (err) {
            console.error(`❌ Failed to send message to ${telegramId}:`, err.message);
            return { success: false, message: 'Failed to send code to Telegram' };
        }
    } catch (err) {
        console.error('❌ Error generating verification code:', err);
        return { success: false, message: 'Error generating code' };
    }
}

async function verifyCode(telegramId, code) {
    try {
        const verification = await Verification.findOne({
            telegramId,
            code,
            verified: false,
            expiresAt: { $gt: new Date() }
        });
        
        if (!verification) {
            return { success: false, message: 'Invalid or expired code' };
        }
        
        if (verification.attempts >= 5) {
            return { success: false, message: 'Too many attempts. Code expired.' };
        }
        
        verification.attempts += 1;
        
        if (verification.code === code) {
            verification.verified = true;
            await verification.save();
            console.log(`✅ Code verified for ${telegramId}`);
            return { success: true, message: 'Code verified!', orderId: verification.orderId };
        } else {
            await verification.save();
            return { success: false, message: `Invalid code. Attempts: ${verification.attempts}/5` };
        }
    } catch (err) {
        console.error('❌ Error verifying code:', err);
        return { success: false, message: 'Error verifying code' };
    }
}

// TELEGRAM BOT COMMANDS
bot.onText(/\/start/, (msg) => {
    const chatId = msg.chat.id;
    bot.sendMessage(chatId, `
👋 Welcome to AURA CORP x WSTORE Bot!

This bot verifies your orders with security codes.

When you place an order, you'll receive a verification code here.

Commands:
/verify <code> - Verify your order
/help - Show help
/orders - View your orders

Stay secure! 🔒
    `);
});

bot.onText(/\/verify (.+)/, async (msg, match) => {
    const chatId = msg.chat.id;
    const code = match[1].toUpperCase();
    
    const result = await verifyCode(chatId, code);
    
    if (result.success) {
        bot.sendMessage(chatId, `
✅ ORDER VERIFIED!

Order ID: #${result.orderId.toString().substring(0, 8)}

Your order is confirmed. Download your tools in your account.
        `);
    } else {
        bot.sendMessage(chatId, `❌ ${result.message}`);
    }
});

bot.onText(/\/help/, (msg) => {
    const chatId = msg.chat.id;
    bot.sendMessage(chatId, `
📖 AURA CORP x WSTORE Bot Help

When you place an order:
1. You'll receive a verification code
2. Reply: /verify <code>
3. Your order will be confirmed

Example: /verify ABC123

Questions? Contact support.
    `);
});

bot.on('message', (msg) => {
    const chatId = msg.chat.id;
    
    // Store telegram ID for reference
    console.log(`Message from ${chatId}: ${msg.text}`);
});

// EXPORT FUNCTIONS
module.exports = {
    bot,
    Verification,
    Payment,
    sendVerificationCode,
    verifyCode,
    generateCode
};

console.log('🤖 Telegram Bot Ready');
