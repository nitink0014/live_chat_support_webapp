
export const isAllowedWidgetOrigin = (
    origin,
    allowedDomains = []
) => {
    if (!origin || !Array.isArray(allowedDomains)) {
        return false;
    }

    try {
        const requestOrigin = new URL(origin);

        if (!['http:', 'https:'].includes(requestOrigin.protocol)) {
            return false;
        }

        const hostname = requestOrigin.hostname.toLowerCase();
        const port = requestOrigin.port;

        return allowedDomains.some((domain) => {
            if (typeof domain !== 'string' || !domain.trim()) {
                return false;
            }

            const value = domain.trim().toLowerCase();

            // Wildcard subdomain support: *.example.com
            if (value.startsWith('*.')) {
                const baseDomain = value.slice(2);

                return (
                    hostname !== baseDomain &&
                    hostname.endsWith(`.${baseDomain}`)
                );
            }

            let configuredUrl;

            try {
                configuredUrl = new URL(
                    value.includes('://')
                        ? value
                        : `https://${value}`
                );
            } catch {
                return false;
            }

            // Hostname must match
            if (
                hostname !== configuredUrl.hostname.toLowerCase()
            ) {
                return false;
            }

            // If a port is configured, require an exact match
            if (configuredUrl.port) {
                return port === configuredUrl.port;
            }

            return true;
        });
    } catch {
        return false;
    }
};
