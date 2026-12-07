
const Therapist = require("../models/Therapist");

// Generate a unique URL-friendly slug
const generateSlug = async (name) => {
    const normalizedName = name
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "");

    let baseSlug = normalizedName
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9\s-]/g, "")
        .replace(/\s+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "");

    if (!baseSlug) {
        baseSlug = "therapist";
    }

    let slug = baseSlug;
    let count = 1;

    // Check whether the slug already exists
    while (await Therapist.exists({ slug })) {
        slug = `${baseSlug}-${count}`;
        count++;
    }

    return slug;
};

module.exports = generateSlug;
