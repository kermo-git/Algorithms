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

export default {
    highlight(text: string) {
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
    },

    brackets: new Map([
        ['(', ')'],
        ['{', '}']
    ]),

    ispectLine(before_caret: string, after_caret: string) {
        let open_paren = !!before_caret.match(/(\()\s*$/g)
        let open_curly = !!before_caret.match(/({)\s*$/g)
        let close_paren = !!after_caret.match(/^\s*(\))/g)
        let close_curly = !!after_caret.match(/^\s*(})/g)

        return {
            openBlock: open_paren || open_curly,
            closeBlock:
                (open_paren && close_paren) || (open_curly && close_curly)
        }
    }
}
