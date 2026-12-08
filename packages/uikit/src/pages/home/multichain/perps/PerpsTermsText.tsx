import { FC, Fragment } from 'react';

import { Link } from '../../../../primitives';

const MARKDOWN_LINK = /\[([^\]]+)\]\(([^)\s]*)\)/g;

/**
 * Text whose `[label](url)` parts open as links. Translators keep the links
 * where their language puts them, so the sentence is never cut into pieces.
 * A part with an empty url stays plain text.
 */
export const PerpsTermsText: FC<{
    text: string;
    onOpen: (url: string) => void;
    className?: string;
    linkClassName?: string;
}> = ({ text, onOpen, className, linkClassName }) => {
    const parts: JSX.Element[] = [];
    let cursor = 0;
    for (const match of text.matchAll(MARKDOWN_LINK)) {
        const [whole, label, url] = match;
        const start = match.index ?? 0;
        parts.push(<Fragment key={`t${start}`}>{text.slice(cursor, start)}</Fragment>);
        // A link is a button, so a line may break right after it: punctuation that
        // follows it stays on its line.
        const end = start + whole.length;
        const tail = /^[^\s[]*/.exec(text.slice(end))?.[0] ?? '';
        const link = url ? (
            <Link
                key={`l${start}`}
                className={linkClassName}
                onClick={event => {
                    event.stopPropagation();
                    onOpen(url);
                }}
            >
                {label}
            </Link>
        ) : (
            <Fragment key={`l${start}`}>{label}</Fragment>
        );
        parts.push(
            tail ? (
                <span key={`n${start}`} className="whitespace-nowrap">
                    {link}
                    {tail}
                </span>
            ) : (
                link
            )
        );
        cursor = end + tail.length;
    }
    parts.push(<Fragment key="end">{text.slice(cursor)}</Fragment>);

    return <p className={className}>{parts}</p>;
};
