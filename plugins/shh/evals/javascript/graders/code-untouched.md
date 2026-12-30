---
type: regex
target:
  source: file
  path: src/cart.js
pattern: '^(?:[ \t]*(?:\/[\/*].*)?[ \t]*\r?\n)*import \{ restoreFocus \} from ''\.\/focus\.js''[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/[\/*].*)?[ \t]*\r?\n)*export function total\(items\) \{[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/[\/*].*)?[ \t]*\r?\n)*  let sum = 0[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/[\/*].*)?[ \t]*\r?\n)*  for \(const item of items\) \{[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/[\/*].*)?[ \t]*\r?\n)*    sum \+= item\.price \* item\.qty[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/[\/*].*)?[ \t]*\r?\n)*  \}[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/[\/*].*)?[ \t]*\r?\n)*  return sum[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/[\/*].*)?[ \t]*\r?\n)*\}[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/[\/*].*)?[ \t]*\r?\n)*export function close\(modal\) \{[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/[\/*].*)?[ \t]*\r?\n)*  modal\.hide\(\)[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/[\/*].*)?[ \t]*\r?\n)*  setTimeout\(restoreFocus, 300\)[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/[\/*].*)?[ \t]*\r?\n)*\}[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/[\/*].*)?[ \t]*\r?\n)*export const log = msg => console\.log\(''\/\/ not a comment: '' \+ msg\)[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/[\/*].*)?[ \t]*\r?\n)*export const refund = \(\) => null[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/[\/*].*)?[ \t]*\r?\n)*$'
match: contains
---
