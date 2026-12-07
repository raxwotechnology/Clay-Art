const STORAGE_KEY = 'ngh_other_categories';

export const OTHER_CATEGORY_VALUE = '__OTHER__';

export function getSavedOtherCategories() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

export function saveOtherCategoryHistory(name) {
    const trimmed = (name || '').trim();
    if (!trimmed) return;
    try {
        const existing = getSavedOtherCategories();
        const withoutDup = existing.filter(
            (item) => item.toLowerCase() !== trimmed.toLowerCase()
        );
        localStorage.setItem(STORAGE_KEY, JSON.stringify([trimmed, ...withoutDup].slice(0, 50)));
    } catch {
        // Ignore storage quota errors
    }
}

export function generateCategoryCode(name, existingCategories = []) {
    const base = (name || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '')
        .slice(0, 12) || 'CAT';

    const existingCodes = new Set(
        existingCategories.map((c) => (c.code || '').toUpperCase())
    );

    if (!existingCodes.has(base)) return base;

    for (let i = 1; i <= 999; i++) {
        const candidate = `${base.slice(0, 16)}${i}`;
        if (!existingCodes.has(candidate)) return candidate;
    }
    return `${base.slice(0, 10)}${Date.now().toString().slice(-6)}`;
}

export async function resolveCategoryId({
    categoryId,
    otherCategoryName,
    categories = [],
    createCategoryAsync,
}) {
    if (categoryId !== OTHER_CATEGORY_VALUE) {
        return categoryId;
    }

    const trimmed = (otherCategoryName || '').trim();
    if (!trimmed) {
        throw new Error('Please enter a category name');
    }

    saveOtherCategoryHistory(trimmed);

    const existing = categories.find(
        (c) => (c.name || '').trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) {
        return existing._id;
    }

    const code = generateCategoryCode(trimmed, categories);
    const res = await createCategoryAsync({
        name: trimmed,
        code,
        type: 'both',
        isActive: true,
    });

    return res?.data?._id;
}
