import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import User from './src/models/User.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env') });

const DEFAULT_PASSWORD = 'password123';

const ROLE_ACCOUNTS = [
    {
        role: 'admin',
        label: 'Administrator',
        firstName: 'System',
        lastName: 'Admin',
        email: 'admin@admin.com',
        phone: '+94770000001',
        permissions: ['adjust_stock', 'manage_prices', 'approve_po', 'manage_users'],
    },
    {
        role: 'manager',
        label: 'Manager',
        firstName: 'Store',
        lastName: 'Manager',
        email: 'manager@admin.com',
        phone: '+94770000002',
        permissions: ['adjust_stock', 'manage_prices', 'approve_po'],
    },
    {
        role: 'accountant',
        label: 'Accountant',
        firstName: 'Chief',
        lastName: 'Accountant',
        email: 'accountant@admin.com',
        phone: '+94770000003',
        permissions: ['approve_po'],
    },
    {
        role: 'sales_manager',
        label: 'Sales Manager',
        firstName: 'Sales',
        lastName: 'Manager',
        email: 'salesmanager@admin.com',
        phone: '+94770000004',
        permissions: ['manage_prices'],
    },
    {
        role: 'sales_rep',
        label: 'Sales Rep / POS',
        firstName: 'Sales',
        lastName: 'Representative',
        email: 'salesrep@admin.com',
        phone: '+94770000005',
        permissions: [],
    },
    {
        role: 'warehouse_staff',
        label: 'Warehouse Staff',
        firstName: 'Warehouse',
        lastName: 'Officer',
        email: 'warehouse@admin.com',
        phone: '+94770000006',
        permissions: ['adjust_stock'],
    },
    {
        role: 'production_staff',
        label: 'Production Staff',
        firstName: 'Production',
        lastName: 'Officer',
        email: 'production@admin.com',
        phone: '+94770000007',
        permissions: [],
    },
    {
        role: 'inventory_admin',
        label: 'Inventory Admin',
        firstName: 'Inventory',
        lastName: 'Admin',
        email: 'inventory@admin.com',
        phone: '+94770000008',
        permissions: ['adjust_stock', 'manage_prices'],
    },
    {
        role: 'staff',
        label: 'General Staff',
        firstName: 'General',
        lastName: 'Staff',
        email: 'staff@admin.com',
        phone: '+94770000009',
        permissions: [],
    },
    {
        role: 'customer',
        label: 'Customer (Price Checker)',
        firstName: 'Demo',
        lastName: 'Customer',
        email: 'customer@admin.com',
        phone: '+94770000010',
        permissions: [],
    },
];

const seedRoleLogins = async () => {
    const mongoUri =
        process.env.MONGO_URI ||
        process.env.MONGODB_URI ||
        'mongodb://localhost:27017/wholesale_system';

    await mongoose.connect(mongoUri);
    console.log('✓ Connected to MongoDB');

    for (const acc of ROLE_ACCOUNTS) {
        let user = await User.findOne({ email: acc.email }).select('+password');

        if (user) {
            user.role = acc.role;
            user.isActive = true;
            user.deletedAt = null;
            user.failedLoginAttempts = 0;
            user.lockedUntil = undefined;
            if (!user.permissions || user.permissions.length === 0) {
                user.permissions = acc.permissions;
            }
            const alreadyMatches = await user.matchPassword(DEFAULT_PASSWORD);
            if (!alreadyMatches) {
                user.password = DEFAULT_PASSWORD;
            }
            await user.save();
            console.log(`✓ Verified/Updated [${acc.role}] -> ${acc.email}`);
        } else {
            user = new User({
                firstName: acc.firstName,
                lastName: acc.lastName,
                email: acc.email,
                phone: acc.phone,
                password: DEFAULT_PASSWORD,
                role: acc.role,
                permissions: acc.permissions,
                isActive: true,
            });
            await user.save();
            console.log(`✓ Created [${acc.role}] -> ${acc.email}`);
        }
    }

    await mongoose.disconnect();
    console.log('\nAll role logins are ready!');
};

seedRoleLogins().catch((err) => {
    console.error('✗ Error creating role logins:', err);
    process.exit(1);
});
