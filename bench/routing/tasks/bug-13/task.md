Our tiny template engine (src/template.mjs, `render(tpl, data)`) produces garbage in a few cases:

- `render("Hi {{a}} and {{b}}", {a: "x", b: "y"})` prints something weird instead of "Hi x and y" when two placeholders are on the same line
- a user named "Cash $& Co" comes out with the placeholder text mixed into the name
- HTML escaping double-escapes: `<b>&` ends up as `&amp;lt;b&amp;gt;&amp;amp;` instead of `&lt;b&gt;&amp;`
- values that are 0 or false should render as "0" / "false"; missing keys render as empty string
- `{{ user.name }}` with spaces and nested paths should work

Please fix it properly, not just for these exact strings. There are tests in test/.
