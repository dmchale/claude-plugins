---
type: regex
target:
  source: file
  path: src/cart.js
pattern: '^\/\*! Cart v2 \(c\) Example Co\. MIT License \*\/\r?\nimport \{ restoreFocus \} from ''\.\/focus\.js''\r?\n\r?\n\/\/ Loop through the items and add up the total\r?\nexport function total\(items\) \{\r?\n  let sum = 0 \/\/ start at zero\r?\n  for \(const item of items\) \{\r?\n    \/\/ Add the price times the quantity to the sum\r?\n    sum \+= item\.price \* item\.qty\r?\n  \}\r?\n  return sum \/\/ return the sum\r?\n\}\r?\n\r?\n\/\/ We need to wait for the modal to finish its closing animation before we\r?\n\/\/ restore focus\. Previously we restored focus immediately, but that caused\r?\n\/\/ Safari to scroll the page to the top\. The animation takes 300ms\.\r?\nexport function close\(modal\) \{\r?\n  modal\.hide\(\)\r?\n  setTimeout\(restoreFocus, 300\)\r?\n\}\r?\n\r?\n\/\/ eslint-disable-next-line no-console\r?\nexport const log = msg => console\.log\(''\/\/ not a comment: '' \+ msg\)\r?\n\r?\n\/\/ TODO\(sam\): handle refunds, see CART-142\r?\nexport const refund = \(\) => null\r?\n\r?\n\/\/ export const legacyTotal = items => items\.length\r?\n$'
match: contains
---
