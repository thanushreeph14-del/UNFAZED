import { useEffect } from "react";

export const DEFAULT_DOCUMENT_TITLE = "UNFAZED | Your Therapy Space";

export function formatUserDocumentTitle(name) {
    const displayName = typeof name === "string" ? name.trim() : "";
    return displayName ? `${displayName} | UNFAZED` : DEFAULT_DOCUMENT_TITLE;
}

export function useDocumentTitle(name) {
    useEffect(() => {
        document.title = formatUserDocumentTitle(name);
    }, [name]);
}
