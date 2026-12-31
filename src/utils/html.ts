import type { DefaultTreeAdapterTypes } from "parse5";
import { parse } from "parse5";

export type HtmlNode = DefaultTreeAdapterTypes.Node;
export const parseHTML = parse;

export function attr(node: HtmlNode | undefined, name: string): string | undefined {
    if (node && "attrs" in node) {
        return node.attrs.find((attribute) => attribute.name === name)?.value;
    }
}

// Iterative document-order traversal keeps deeply nested pages off the call stack.
function* descendants(root: HtmlNode | undefined) {
    if (!(root && "childNodes" in root)) {
        return;
    }
    const stack = [...root.childNodes].reverse();
    while (stack.length) {
        const node = stack.pop();
        if (!node) {
            break;
        }
        yield node;
        if ("childNodes" in node) {
            for (let i = node.childNodes.length - 1; i >= 0; i -= 1) {
                stack.push(node.childNodes[i]);
            }
        }
    }
}

export function elements(
    root: HtmlNode | undefined,
    tag?: string,
    className?: string
): DefaultTreeAdapterTypes.Element[] {
    const matches: DefaultTreeAdapterTypes.Element[] = [];
    for (const node of descendants(root)) {
        if (!("tagName" in node) || (tag && node.tagName !== tag)) {
            continue;
        }
        if (!className || attr(node, "class")?.split(/\s+/u).includes(className)) {
            matches.push(node);
        }
    }
    return matches;
}

export function textContent(node: HtmlNode | undefined): string {
    let text = "";
    for (const child of descendants(node)) {
        if ("value" in child) {
            text += child.value;
        }
    }
    return text;
}
