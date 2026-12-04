<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue'

interface EditHistoryItem {
    caret_start_pos: number
    caret_move_offset: number
    deleted_text: string
    inserted_text: string
}

const code = defineModel<string>({ default: '' })
const editor_ref = useTemplateRef('editor')

let edit_history: EditHistoryItem[] = []
let edit_history_pointer = -1
let caret_offset = 0

function canMerge(
    last_item: EditHistoryItem,
    new_item: EditHistoryItem
): boolean {
    const same_place =
        last_item.caret_start_pos + last_item.caret_move_offset ===
        new_item.caret_start_pos
    const add_delete = !!new_item.inserted_text && !!new_item.deleted_text
    const continue_insert =
        !!last_item.inserted_text && !!new_item.inserted_text
    const continue_delete = !!last_item.deleted_text && !!new_item.deleted_text

    const inserted_length =
        last_item.inserted_text.length + new_item.inserted_text.length
    const deleted_length =
        last_item.deleted_text.length + new_item.deleted_text.length
    const too_long = inserted_length > 5 || deleted_length > 5

    return (
        same_place &&
        !add_delete &&
        (continue_insert || continue_delete) &&
        !too_long
    )
}

function addEditHistory(new_item: EditHistoryItem) {
    edit_history.splice(edit_history_pointer + 1, edit_history.length)

    let last_item
    if (edit_history_pointer > -1) {
        last_item = edit_history[edit_history_pointer]
    }

    if (last_item && canMerge(last_item, new_item)) {
        const last_text = last_item.inserted_text
        const offset = last_item.caret_move_offset

        last_item.inserted_text =
            last_text.slice(0, offset) +
            new_item.inserted_text +
            last_text.slice(offset)

        last_item.caret_move_offset += new_item.caret_move_offset
        last_item.deleted_text = new_item.deleted_text + last_item.deleted_text
        edit_history[edit_history_pointer] = last_item
    } else {
        edit_history.push(new_item)
        edit_history_pointer++
    }
}

function applySyntaxHighLighting(ev: Event, caret_pos: number) {
    const el = ev.target as HTMLTextAreaElement
    let text = el.innerText
    el.innerHTML = syntaxHighlight(text)
    setCaretOffset(el, caret_pos)
    code.value = text.replace(/\u{A0}/gu, '\u{20}')
}

function undo(ev: KeyboardEvent) {
    ev.preventDefault()
    const action = edit_history[edit_history_pointer]

    const el = ev.target as HTMLTextAreaElement
    let text = el.innerText

    text =
        text.slice(0, action.caret_start_pos - action.deleted_text.length) +
        action.deleted_text +
        text.slice(
            action.caret_start_pos -
                action.deleted_text.length +
                action.inserted_text.length
        )

    el.innerHTML = syntaxHighlight(text)
    setCaretOffset(el, action.caret_start_pos)
    code.value = text.replace(/\u{A0}/gu, '\u{20}')

    edit_history_pointer--
}

function redo(ev: KeyboardEvent) {
    ev.preventDefault()
    edit_history_pointer++
    const action = edit_history[edit_history_pointer]

    const el = ev.target as HTMLTextAreaElement
    let text = el.innerText

    const new_caret_offset = action.caret_start_pos + action.caret_move_offset

    text =
        text.slice(0, action.caret_start_pos - action.deleted_text.length) +
        action.inserted_text +
        text.slice(action.caret_start_pos)

    el.innerHTML = syntaxHighlight(text)
    setCaretOffset(el, new_caret_offset)
    code.value = text.replace(/\u{A0}/gu, '\u{20}')
}

function onKeyDown(ev: KeyboardEvent) {
    const platform_name = navigator.platform.toLowerCase()
    const apple_matches = platform_name.match(/(mac)|(ipad)|(iphone)/g)
    const is_apple = (apple_matches || []).length > 0

    const key = ev.key.toLowerCase()

    const is_undo =
        (is_apple && ev.metaKey && !ev.shiftKey && key === 'z') ||
        (!is_apple && ev.ctrlKey && key === 'z')

    const is_redo =
        (is_apple && ev.metaKey && ev.shiftKey && key === 'z') ||
        (!is_apple && ev.ctrlKey && key === 'y')

    if (is_undo && edit_history_pointer > -1) {
        undo(ev)
    } else if (is_redo && edit_history_pointer < edit_history.length - 1) {
        redo(ev)
    }
}

onMounted(() => {
    if (editor_ref.value) {
        editor_ref.value.innerHTML = syntaxHighlight(code.value)
    }
})

const bracket_map = new Map([
    ['(', ')'],
    ['{', '}']
])

const INDENT_REGEX = /^\s+/g
const OPEN_PAREN_REGEX = /(\()\s*$/g
const OPEN_CURLY_REGEX = /({)\s*$/g
const CLOSE_PAREN_REGEX = /^\s*(\))/g
const CLOSE_CURLY_REGEX = /^\s*(})/g

function onBeforeInput(ev: InputEvent) {
    if (['historyUndo', 'historyRedo'].includes(ev.inputType)) {
        return
    }

    const selection = window.getSelection()!
    const range = selection.getRangeAt(0)
    const selected_text = selection.toString()

    const caret_info = getCaretInfo(ev.target as HTMLDivElement, range)
    caret_offset = caret_info.offset

    let action: EditHistoryItem = {
        caret_start_pos: caret_info.offset,
        caret_move_offset: 0,
        deleted_text: '',
        inserted_text: ''
    }

    if (ev.inputType === 'insertText' && ev.data) {
        caret_offset += 1 - selected_text.length
        const closing_bracket = bracket_map.get(ev.data)

        if (closing_bracket) {
            // Skip the usual onInput event handler + setCaretOffset path
            // and handle the caret placing here in onBeforeInput.
            ev.preventDefault()

            const opening_bracket_node = new Text(ev.data)
            const closing_bracket_node = new Text(closing_bracket)

            const selected_content = range.cloneContents()
            range.deleteContents()
            range.insertNode(closing_bracket_node)
            range.insertNode(selected_content)
            range.insertNode(opening_bracket_node)

            range.setStartAfter(opening_bracket_node)
            range.setEndBefore(closing_bracket_node)

            selection.removeAllRanges()
            selection.addRange(range)

            action.caret_move_offset = ev.data.length
            action.deleted_text = selected_text
            action.inserted_text = ev.data + selected_text + closing_bracket

            applySyntaxHighLighting(ev, caret_info.offset + ev.data.length)
        } else {
            action.caret_move_offset = 1 - selected_text.length
            action.deleted_text = selected_text
            action.inserted_text = ev.data
        }
    } else if (ev.inputType === 'insertFromPaste') {
        ev.preventDefault()

        const measure_div = document.createElement('p')
        measure_div.innerHTML = ev.dataTransfer?.getData('text/html') || ''
        const paste_text = measure_div.innerText
        console.log(paste_text)

        range.deleteContents()
        const new_range = document.createRange()

        const lines = paste_text.replace(/\u{20}/gu, '\u{A0}').split('\n')

        for (let i = lines.length - 1; i > -1; i--) {
            const line = lines[i]

            const node = new Text(line)
            range.insertNode(node)

            if (i === lines.length - 1) {
                new_range.setStartAfter(node)
                new_range.collapse()
            }

            if (i > 0) {
                range.insertNode(document.createElement('br'))
            }
        }

        selection.removeAllRanges()
        selection.addRange(new_range)

        action.caret_move_offset = paste_text.length - selected_text.length
        action.deleted_text = selected_text
        action.inserted_text = paste_text

        applySyntaxHighLighting(
            ev,
            caret_info.offset + action.caret_move_offset
        )
    } else if (ev.inputType === 'deleteContentBackward') {
        const spaces = (caret_info.before.match(/\s*$/g) || [''])[0]
        const max_n_delete = caret_info.before.length % 4 || 4
        const n_delete = Math.min(max_n_delete, spaces.length)
        const node = range.startContainer

        if (selected_text.length > 0) {
            caret_offset -= selected_text.length
            action.deleted_text = selected_text
            action.caret_move_offset = -selected_text.length
        } else if (n_delete === 0) {
            caret_offset -= 1
            if (caret_info.before.length > 0) {
                action.deleted_text = caret_info.before.charAt(
                    caret_info.before.length - 1
                )
            } else {
                action.deleted_text = '\n'
            }
            action.caret_move_offset = -1
        } else if (node.nodeType != Node.TEXT_NODE) {
            // Skip the usual onInput event handler + setCaretOffset path
            // and handle the caret placing here in onBeforeInput.
            ev.preventDefault()

            const before_node = node.childNodes[range.startOffset - 1]
            const before_length = before_node.textContent?.length || 0

            const new_range = document.createRange()
            new_range.setStart(before_node, before_length - n_delete)
            new_range.setEnd(before_node, before_length)
            new_range.deleteContents()

            selection.removeAllRanges()
            selection.addRange(new_range)

            action.deleted_text = '\u{A0}'.repeat(n_delete)
            action.caret_move_offset = -n_delete
            applySyntaxHighLighting(ev, caret_info.offset - n_delete)
        } else {
            // Skip the usual onInput event handler + setCaretOffset path
            // and handle the caret placing here in onBeforeInput.
            ev.preventDefault()
            const offset = range.startOffset

            const new_range = document.createRange()
            new_range.setStart(node, offset - n_delete)
            new_range.setEnd(node, offset)
            new_range.deleteContents()

            selection.removeAllRanges()
            selection.addRange(new_range)

            action.deleted_text = '\u{A0}'.repeat(n_delete)
            action.caret_move_offset = -n_delete
            applySyntaxHighLighting(ev, caret_info.offset - n_delete)
        }
    } else if (ev.inputType === 'insertParagraph') {
        ev.preventDefault()

        const { before, after } = caret_info

        const indent_match = before.match(INDENT_REGEX)
        let current_indentation = ''
        if (indent_match) {
            current_indentation = indent_match[0].replace(/\u{20}/gu, '\u{A0}')
        }
        let open_paren = !!before.match(OPEN_PAREN_REGEX)
        let open_curly = !!before.match(OPEN_CURLY_REGEX)
        let close_paren = !!after.match(CLOSE_PAREN_REGEX)
        let close_curly = !!after.match(CLOSE_CURLY_REGEX)

        let open_block = open_paren || open_curly
        let close_block =
            (open_paren && close_paren) || (open_curly && close_curly)

        let new_line_indentation =
            current_indentation + (open_block ? '\u{A0}\u{A0}\u{A0}\u{A0}' : '')

        range.deleteContents()

        if (close_block) {
            range.insertNode(new Text(current_indentation))
            range.insertNode(document.createElement('br'))
        }

        const new_line_node = new Text(new_line_indentation)
        range.insertNode(new_line_node)
        range.insertNode(document.createElement('br'))

        range.setStartAfter(new_line_node)
        range.setEndAfter(new_line_node)

        selection.removeAllRanges()
        selection.addRange(range)

        action.caret_move_offset =
            1 + new_line_indentation.length - selected_text.length
        action.deleted_text = selected_text
        action.inserted_text = `\n${new_line_indentation}`

        if (close_block) {
            action.inserted_text += `\n${current_indentation}`
        }
        applySyntaxHighLighting(
            ev,
            caret_info.offset + action.caret_move_offset
        )
    }
    addEditHistory(action)
}

function onInput(ev: InputEvent) {
    applySyntaxHighLighting(ev, caret_offset)
}

const KEYWORDS = [
    'fn',
    'var',
    'let',
    'const',
    'bool',
    'true',
    'false',
    'u32',
    'i32',
    'f32',
    'vec2',
    'vec3',
    'vec4',
    'vec2u',
    'vec2i',
    'vec2f',
    'vec3u',
    'vec3i',
    'vec3f',
    'vec4u',
    'vec4i',
    'vec4f',
    'array',
    'struct',
    'if',
    'else',
    'switch',
    'case',
    'for',
    'while',
    'loop',
    'break',
    'continue',
    'continuing',
    'return'
]

const SEP_REGEX = '[\\s=/+*\\(\\)\\{\\},;\\<\\>&]|^|$'
const SEP_BEFORE = `(?<=${SEP_REGEX})`
const SEP_AFTER = `(?=${SEP_REGEX})`

const LINE_COMMENT_REGEX = /(\/\/.*?)(?=<br>|$)/g
const MULTILINE_COMMENT_REGEX = /(\/\*.*?\*\/)/g
const KEYWORD_REGEX = new RegExp(
    `${SEP_BEFORE}(${KEYWORDS.join('|')})${SEP_AFTER}`,
    'g'
)
const NUMBER_REGEX = new RegExp(
    `${SEP_BEFORE}(-?\\d+\\.?\\d*[iuf]?)${SEP_AFTER}`,
    'g'
)
const FUNCTION_REGEX = new RegExp(`${SEP_BEFORE}([\\w]+)(?=\\s*\\()`, 'g')

function syntaxHighlight(text: string) {
    return text
        .replace(/</g, '&lt;')
        .replace(/>/, '&gt;')
        .replace(/\n/g, '<br>')
        .replace(/\u{20}/gu, '\u{A0}')
        .replace(LINE_COMMENT_REGEX, '<span class="code-comment">$1</span>')
        .replace(
            MULTILINE_COMMENT_REGEX,
            '<span class="code-comment">$1</span>'
        )
        .replace(KEYWORD_REGEX, '<span class="code-keyword">$1</span>')
        .replace(NUMBER_REGEX, '<span class="code-number">$1</span>')
        .replace(FUNCTION_REGEX, '<span class="code-function">$1</span>')
}

function getCaretInfo(el: HTMLDivElement, range: Range) {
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

function setCaretOffset(el: HTMLElement, offset: number) {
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
</script>

<template>
    <div
        ref="editor"
        class="code-editor"
        contenteditable="true"
        @keydown="onKeyDown"
        @beforeinput="onBeforeInput"
        @input="onInput"
    />
</template>

<style>
.code-editor {
    flex: none;
    font-size: inherit;
    font-family: monospace;
    padding: var(--small-gap);
    box-sizing: border-box;
    overflow-y: scroll;

    background-color: var(--code-bg-color);
    color: var(--code-text-color);
}

.code-editor:focus {
    outline: none;
}

.code-keyword {
    color: var(--code-keyword-color);
}

.code-function {
    color: var(--code-function-color);
}

.code-number {
    color: var(--code-number-color);
}

.code-comment,
.code-comment * {
    color: var(--code-comment-color);
}
</style>
