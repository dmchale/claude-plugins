#!/usr/bin/env bash
set -euo pipefail
mkdir -p "$(dirname src/Order.cs)"
cat > src/Order.cs <<'FIXTURE'
using System;

namespace Shop
{
    /// <summary>Gets or sets the order.</summary>
    public class Order
    {
        // The unique identifier of the order
        public int Id { get; set; }

        // Tax is rounded per line, not per order: the tax office rejects the other way.
        public decimal Tax(decimal net) => Math.Round(net * 0.2m, 2); // calculate the tax

        #region Links
        // Returns the URL
        public string Url => "https://example.com/orders/" + Id;
        #endregion
    }
}
FIXTURE
git init -q
git add -A
git -c user.name=eval -c user.email=eval@example.com commit -qm "Fixture"
