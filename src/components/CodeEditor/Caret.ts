export function getCaretInfo(el: HTMLDivElement, range: Range) {
    let offset = 0
    let line_offset = 0
    let caret_found = false
    let text_line = ''
    let line_index = 0

    function walk(node: Node, is_root = false) {
        if (!is_root) {
            if (node.nodeType === Node.TEXT_NODE) {
                const node_text = node.textContent || ''
                text_line += node_text

                if (node === range.endContainer) {
                    caret_found = true
                    offset += range.endOffset
                    line_offset += range.endOffset
                } else if (!caret_found) {
                    offset += node_text.length
                    line_offset += node_text.length
                }
            } else if (node.nodeName === 'BR') {
                if (node === range.endContainer || !caret_found) {
                    offset += 1
                    line_offset = 0
                    text_line = ''
                    line_index++
                }
                if (node === range.endContainer || caret_found) {
                    return true
                }
            }
        }

        if (
            node === range.endContainer &&
            ['DIV', 'SPAN'].includes(node.nodeName)
        ) {
            // When a DIV node is the selection range endContainer, the endOffset
            // attribute tells the number of child nodes before the text caret,
            // not the number of characters inside a text node.
            caret_found = true

            for (let i = 0; i < node.childNodes.length; i++) {
                const child = node.childNodes[i]
                if (child.nodeName === 'BR') {
                    if (i < range.endOffset) {
                        offset += 1
                        line_offset = 0
                        text_line = ''
                        line_index++
                    } else {
                        return true
                    }
                } else {
                    const node_text = child.textContent || ''
                    text_line += node_text

                    if (i < range.endOffset) {
                        line_offset += node_text.length
                        offset += node_text.length
                    }
                }
            }
        } else {
            for (const child of node.childNodes) {
                if (walk(child)) {
                    return true
                }
            }
        }
        return false
    }

    walk(el, true)

    return {
        offset,
        before: text_line.slice(0, line_offset),
        after: text_line.slice(line_offset),
        line_index
    }
}

export function setCaretOffset(el: HTMLElement, offset: number) {
    const range = document.createRange()
    let current_offset = 0

    function walk(node: Node, is_root = false) {
        if (!is_root) {
            if (node.nodeType === Node.TEXT_NODE) {
                const next_offset = current_offset + (node as Text).length

                if (offset <= next_offset) {
                    range.setStart(node, offset - current_offset)
                    range.collapse(true)
                    return true
                }
                current_offset = next_offset
            } else if (node.nodeName === 'BR') {
                current_offset += 1
                if (offset === current_offset) {
                    range.setStartAfter(node)
                    range.collapse(true)
                    return true
                }
            }
        }
        for (const child of node.childNodes) {
            if (walk(child)) {
                return true
            }
        }
        return false
    }

    if (offset === 0 && el.childNodes[0].nodeName === 'BR') {
        range.setStartBefore(el.childNodes[0])
        range.collapse(true)
    } else {
        walk(el, true)
    }

    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
}
