<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue'

import { getCaretInfo, setCaretOffset } from './Caret'
import WGSL from './WGSL'
import { EditHistory, EditAction } from './EditHistory'

interface LanguageSyntax {
    highlight(text: string): string
    brackets: Map<string, string>
    ispectLine(
        before_caret: string,
        after_caret: string
    ): {
        openBlock: boolean
        closeBlock: boolean
    }
}

interface Props {
    language?: LanguageSyntax
}
const props = defineProps<Props>()
const language = props.language || WGSL

const code = defineModel<string>({ default: '' })
const editor_ref = useTemplateRef('editor')

let edit_history = new EditHistory()
let caret_offset = 0

function applySyntaxHighLighting(ev: Event, caret_pos: number) {
    const el = ev.target as HTMLDivElement
    let text = el.innerText
    el.innerHTML = language.highlight(text)
    setCaretOffset(el, caret_pos)
    code.value = text.replace(/\u{A0}/gu, '\u{20}')
}

function undo(ev: KeyboardEvent) {
    ev.preventDefault()

    const el = ev.target as HTMLDivElement
    const { text, caretPos } = edit_history.undo(el.innerText)

    el.innerHTML = language.highlight(text)
    setCaretOffset(el, caretPos)
    code.value = text.replace(/\u{A0}/gu, '\u{20}')
}

function redo(ev: KeyboardEvent) {
    ev.preventDefault()

    const el = ev.target as HTMLDivElement
    const { text, caretPos } = edit_history.redo(el.innerText)

    el.innerHTML = language.highlight(text)
    setCaretOffset(el, caretPos)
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

    if (is_undo && edit_history.canUndo()) {
        undo(ev)
    } else if (is_redo && edit_history.canRedo()) {
        redo(ev)
    }
}

onMounted(() => {
    if (editor_ref.value) {
        editor_ref.value.innerHTML = language.highlight(code.value)
    }
})

const INDENT_REGEX = /^\s+/g

function onBeforeInput(ev: InputEvent) {
    if (['historyUndo', 'historyRedo'].includes(ev.inputType)) {
        return
    }

    const selection = window.getSelection()!
    const range = selection.getRangeAt(0)
    const selected_text = selection.toString()

    const caret_info = getCaretInfo(ev.target as HTMLDivElement, range)
    caret_offset = caret_info.offset

    let action: EditAction = {
        caret_start_pos: caret_info.offset,
        caret_move_offset: 0,
        deleted_text: '',
        inserted_text: ''
    }

    if (ev.inputType === 'insertText' && ev.data) {
        caret_offset += 1 - selected_text.length
        const closing_bracket = language.brackets.get(ev.data)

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
        } else {
            action.caret_move_offset = 1 - selected_text.length
            action.deleted_text = selected_text
            action.inserted_text = ev.data
        }
    } else if (ev.inputType === 'insertFromPaste') {
        ev.preventDefault()

        const temp_div = document.createElement('div')
        temp_div.style.whiteSpace = 'pre-wrap'
        temp_div.innerHTML = ev.dataTransfer?.getData('text/html') || ''

        document.body.appendChild(temp_div)
        const paste_text = temp_div.innerText
        temp_div.remove()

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

        let { openBlock, closeBlock } = language.ispectLine(before, after)

        let new_line_indentation =
            current_indentation + (openBlock ? '\u{A0}\u{A0}\u{A0}\u{A0}' : '')

        range.deleteContents()

        if (closeBlock) {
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

        if (closeBlock) {
            action.inserted_text += `\n${current_indentation}`
        }
        applySyntaxHighLighting(
            ev,
            caret_info.offset + action.caret_move_offset
        )
    }
    edit_history.add(action)
}

function onInput(ev: InputEvent) {
    applySyntaxHighLighting(ev, caret_offset)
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
