import { useState, useRef, useEffect, useMemo } from 'react';
import { OTHER_CATEGORY_VALUE, getSavedOtherCategories } from './categoryHelpers';

export default function CategorySelectWithOther({
    label = 'Category',
    categories = [],
    value = '',
    onChange,
    otherName = '',
    onOtherNameChange,
    error,
    required = false,
    placeholder = 'Select...',
    showCodeInLabel = false,
    className = '',
}) {
    const [showSuggestions, setShowSuggestions] = useState(false);
    const containerRef = useRef(null);

    const isOther = value === OTHER_CATEGORY_VALUE;

    const allSuggestions = useMemo(() => {
        const saved = getSavedOtherCategories();
        const dbNames = categories.map((c) => c.name).filter(Boolean);
        const seen = new Set();
        const merged = [];

        for (const name of [...saved, ...dbNames]) {
            const key = name.trim().toLowerCase();
            if (key && !seen.has(key)) {
                seen.add(key);
                merged.push(name.trim());
            }
        }
        return merged;
    }, [categories]);

    const filteredSuggestions = useMemo(() => {
        const query = (otherName || '').trim().toLowerCase();
        if (!query) return allSuggestions;
        return allSuggestions.filter((item) => item.toLowerCase().includes(query));
    }, [allSuggestions, otherName]);

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (containerRef.current && !containerRef.current.contains(e.target)) {
                setShowSuggestions(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    return (
        <div className={`w-full ${className}`} ref={containerRef}>
            {label && (
                <label className="block text-sm font-medium text-gray-700 mb-1">
                    {label}
                    {required && <span className="text-red-500 ml-0.5">*</span>}
                </label>
            )}

            <select
                value={value || ''}
                onChange={(e) => {
                    const nextVal = e.target.value;
                    onChange?.(nextVal);
                    if (nextVal === OTHER_CATEGORY_VALUE) {
                        setShowSuggestions(true);
                    } else {
                        setShowSuggestions(false);
                        onOtherNameChange?.('');
                    }
                }}
                className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 transition bg-white ${
                    error
                        ? 'border-red-500 focus:ring-red-200'
                        : 'border-gray-300 focus:border-primary-500 focus:ring-primary-200'
                }`}
            >
                <option value="">{placeholder}</option>
                {categories.map((c) => (
                    <option key={c._id} value={c._id}>
                        {showCodeInLabel && c.code ? `${c.name} (${c.code})` : c.name}
                    </option>
                ))}
                <option value={OTHER_CATEGORY_VALUE}>Other</option>
            </select>

            {isOther && (
                <div className="relative mt-2">
                    <input
                        type="text"
                        value={otherName}
                        placeholder="Type new category..."
                        autoComplete="off"
                        onFocus={() => setShowSuggestions(true)}
                        onChange={(e) => {
                            onOtherNameChange?.(e.target.value);
                            setShowSuggestions(true);
                        }}
                        className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 transition text-sm bg-white ${
                            error
                                ? 'border-red-500 focus:ring-red-200'
                                : 'border-gray-300 focus:border-primary-500 focus:ring-primary-200'
                        }`}
                    />

                    {showSuggestions && filteredSuggestions.length > 0 && (
                        <div className="absolute z-30 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-44 overflow-y-auto">
                            {filteredSuggestions.map((item) => (
                                <button
                                    key={item}
                                    type="button"
                                    onClick={() => {
                                        onOtherNameChange?.(item);
                                        setShowSuggestions(false);
                                    }}
                                    className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-primary-50 hover:text-primary-700 transition"
                                >
                                    {item}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
        </div>
    );
}
