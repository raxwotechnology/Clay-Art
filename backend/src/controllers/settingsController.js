import asyncHandler from 'express-async-handler';
import CompanySettings from '../models/CompanySettings.js';
import { getEnvSmsConfig } from '../services/smsService.js';

/**
 * GET /api/settings/company
 * Get the company settings (creates a default one if it doesn't exist)
 */
export const getCompanySettings = asyncHandler(async (req, res) => {
    let settings = await CompanySettings.findOne();

    if (!settings) {
        settings = await CompanySettings.create({
            companyName: 'New Gunasinghe Hardware',
            email: 'gunasinghehardware@gmail.com',
            tagline: 'HARDWARE & WHOLESALE MANAGEMENT',
        });
    }

    res.status(200).json({ success: true, data: settings });
});

/**
 * PUT /api/settings/company
 * Update the company settings
 */
export const updateCompanySettings = asyncHandler(async (req, res) => {
    let settings = await CompanySettings.findOne();

    if (!settings) {
        settings = new CompanySettings();
    }

    const {
        companyName, address, phone, email, website, taxRegistrationNumber, receiptFooterMessage,
        logoUrl, tagline, systemSubtitle
    } = req.body;

    if (companyName !== undefined) settings.companyName = companyName;
    if (address !== undefined) settings.address = address;
    if (phone !== undefined) settings.phone = phone;
    if (email !== undefined) settings.email = email;
    if (website !== undefined) settings.website = website;
    if (taxRegistrationNumber !== undefined) settings.taxRegistrationNumber = taxRegistrationNumber;
    if (receiptFooterMessage !== undefined) settings.receiptFooterMessage = receiptFooterMessage;
    if (logoUrl !== undefined) settings.logoUrl = logoUrl;
    if (tagline !== undefined) settings.tagline = tagline;
    if (systemSubtitle !== undefined) settings.systemSubtitle = systemSubtitle;

    const updatedSettings = await settings.save();
    res.status(200).json({ success: true, data: updatedSettings });
});

/**
 * GET /api/settings/sms
 * Protected: Get SMSlenz gateway configuration for admin/manager
 */
export const getSmsSettings = asyncHandler(async (req, res) => {
    let settings = await CompanySettings.findOne().select('+smsUserId +smsApiKey');
    if (!settings) {
        settings = await CompanySettings.create({
            companyName: 'New Gunasinghe Hardware',
            email: 'gunasinghehardware@gmail.com',
            tagline: 'HARDWARE & WHOLESALE MANAGEMENT',
        });
        settings = await CompanySettings.findById(settings._id).select('+smsUserId +smsApiKey');
    }

    // Show the values actually used for sending: backend/.env overrides the database
    const env = getEnvSmsConfig();
    res.status(200).json({
        success: true,
        data: {
            smsEnabled: settings.smsEnabled !== false,
            smsBaseUrl: env.baseUrl || settings.smsBaseUrl || 'https://smslenz.lk/api',
            smsUserId: env.userId || settings.smsUserId || '',
            smsApiKey: env.apiKey || settings.smsApiKey || '',
            smsSenderId: env.senderId || settings.smsSenderId || '',
            managedByEnv: {
                smsBaseUrl: Boolean(env.baseUrl),
                smsUserId: Boolean(env.userId),
                smsApiKey: Boolean(env.apiKey),
                smsSenderId: Boolean(env.senderId),
            },
        },
    });
});

/**
 * PUT /api/settings/sms
 * Protected: Update SMSlenz gateway configuration
 */
export const updateSmsSettings = asyncHandler(async (req, res) => {
    let settings = await CompanySettings.findOne().select('+smsUserId +smsApiKey');
    if (!settings) {
        settings = new CompanySettings();
    }

    const { smsEnabled, smsBaseUrl, smsUserId, smsApiKey, smsSenderId } = req.body;

    if (smsEnabled !== undefined) settings.smsEnabled = Boolean(smsEnabled);
    if (smsBaseUrl !== undefined) settings.smsBaseUrl = smsBaseUrl;
    if (smsUserId !== undefined) settings.smsUserId = smsUserId;
    if (smsApiKey !== undefined) settings.smsApiKey = smsApiKey;
    if (smsSenderId !== undefined) settings.smsSenderId = String(smsSenderId).trim();

    await settings.save();

    res.status(200).json({
        success: true,
        message: 'SMSlenz settings updated successfully',
        data: {
            smsEnabled: settings.smsEnabled,
            smsBaseUrl: settings.smsBaseUrl,
            smsUserId: settings.smsUserId,
            smsApiKey: settings.smsApiKey,
            smsSenderId: settings.smsSenderId,
        },
    });
});
