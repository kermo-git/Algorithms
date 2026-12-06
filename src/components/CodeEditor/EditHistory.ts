export interface EditAction {
    caret_start_pos: number
    caret_move_offset: number
    deleted_text: string
    inserted_text: string
}

function canMerge(last_item: EditAction, new_item: EditAction): boolean {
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

export class EditHistory {
    history: EditAction[] = []
    history_pointer = -1

    add(action: EditAction) {
        this.history.splice(this.history_pointer + 1, this.history.length)

        let last_item
        if (this.history_pointer > -1) {
            last_item = this.history[this.history_pointer]
        }

        if (last_item && canMerge(last_item, action)) {
            const last_text = last_item.inserted_text
            const offset = last_item.caret_move_offset

            last_item.inserted_text =
                last_text.slice(0, offset) +
                action.inserted_text +
                last_text.slice(offset)

            last_item.caret_move_offset += action.caret_move_offset
            last_item.deleted_text =
                action.deleted_text + last_item.deleted_text
            this.history[this.history_pointer] = last_item
        } else {
            this.history.push(action)
            this.history_pointer++
        }
    }

    canUndo(): boolean {
        return this.history_pointer > -1
    }

    undo(text: string) {
        const action = this.history[this.history_pointer]
        this.history_pointer--

        return {
            text:
                text.slice(
                    0,
                    action.caret_start_pos - action.deleted_text.length
                ) +
                action.deleted_text +
                text.slice(
                    action.caret_start_pos -
                        action.deleted_text.length +
                        action.inserted_text.length
                ),
            caretPos: action.caret_start_pos
        }
    }

    canRedo(): boolean {
        return this.history_pointer < this.history.length - 1
    }

    redo(text: string) {
        this.history_pointer++
        const action = this.history[this.history_pointer]

        return {
            text:
                text.slice(
                    0,
                    action.caret_start_pos - action.deleted_text.length
                ) +
                action.inserted_text +
                text.slice(action.caret_start_pos),
            caretPos: action.caret_start_pos + action.caret_move_offset
        }
    }
}
