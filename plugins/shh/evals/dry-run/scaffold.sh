#!/usr/bin/env bash
set -euo pipefail
mkdir -p "$(dirname src/cart.js)"
cat > src/cart.js <<'FIXTURE'
/*! Cart v2 (c) Example Co. MIT License */
import { restoreFocus } from './focus.js'

// Loop through the items and add up the total
export function total(items) {
  let sum = 0 // start at zero
  for (const item of items) {
    // Add the price times the quantity to the sum
    sum += item.price * item.qty
  }
  return sum // return the sum
}

// We need to wait for the modal to finish its closing animation before we
// restore focus. Previously we restored focus immediately, but that caused
// Safari to scroll the page to the top. The animation takes 300ms.
export function close(modal) {
  modal.hide()
  setTimeout(restoreFocus, 300)
}

// eslint-disable-next-line no-console
export const log = msg => console.log('// not a comment: ' + msg)

// TODO(sam): handle refunds, see CART-142
export const refund = () => null

// export const legacyTotal = items => items.length
FIXTURE
git init -q
git add -A
git -c user.name=eval -c user.email=eval@example.com commit -qm "Fixture"
