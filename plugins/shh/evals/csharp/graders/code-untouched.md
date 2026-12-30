---
type: regex
target:
  source: file
  path: src/Order.cs
pattern: '^(?:[ \t]*(?:\/\/.*)?[ \t]*\r?\n)*using System;[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/\/.*)?[ \t]*\r?\n)*namespace Shop[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/\/.*)?[ \t]*\r?\n)*\{[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/\/.*)?[ \t]*\r?\n)*    public class Order[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/\/.*)?[ \t]*\r?\n)*    \{[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/\/.*)?[ \t]*\r?\n)*        public int Id \{ get; set; \}[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/\/.*)?[ \t]*\r?\n)*        public decimal Tax\(decimal net\) => Math\.Round\(net \* 0\.2m, 2\);[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/\/.*)?[ \t]*\r?\n)*        #region Links[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/\/.*)?[ \t]*\r?\n)*        public string Url => "https:\/\/example\.com\/orders\/" \+ Id;[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/\/.*)?[ \t]*\r?\n)*        #endregion[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/\/.*)?[ \t]*\r?\n)*    \}[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/\/.*)?[ \t]*\r?\n)*\}[ \t]*(?:\/\/.*)?\r?\n(?:[ \t]*(?:\/\/.*)?[ \t]*\r?\n)*$'
match: contains
---
