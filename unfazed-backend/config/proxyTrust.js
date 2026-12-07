function getTrustedProxyAddresses(environment = process.env) {
    const configured = environment.TRUSTED_PROXY_IPS;
    if (typeof configured !== "string" || !configured.trim()) return false;

    const addresses = configured
        .split(",")
        .map((address) => address.trim())
        .filter(Boolean);

    if (
        addresses.length === 0 ||
        addresses.some((address) =>
            ["*", "true"].includes(address.toLowerCase())
        )
    ) {
        throw new Error(
            "TRUSTED_PROXY_IPS must contain explicit proxy IP addresses or CIDRs."
        );
    }

    return addresses;
}

module.exports = { getTrustedProxyAddresses };
