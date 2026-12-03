Our pricing team uses the rules engine in `rulesengine/` and they keep sending me things like this, each from a different customer config:

- "The rule `has(user.email) and lower(user.email) == 'x@y.com'` blows up with an evaluation error for customers with no e-mail instead of just not matching."
- "We have a rule with `total > 100 or vip and region == 'BR'` and VIP-less orders over 100 from other regions get rejected." Also `not customer.age == 21` seems to behave the opposite of what we write.
- "Rules that mention `order_total` or `income` never fire, but the same rule with the field renamed works" (we checked the data three times).
- "Two rules with the same priority apply in the opposite order from the one they're listed in, so the wrong discount wins." And: "a rule that checks `discount == 10` never sees the discount set by the rule before it, even though the earlier rule is listed as fired."
- Also, after an order is processed, someone edited the `fields` returned by `run()` and the next order came out with that edit.

I don't know whether these are one problem or many, and I can't rely on the symptoms pointing at the right place. README.md has the intended semantics (grammar, precedence, evaluation order, what `run()` returns). Please find the real causes and fix the engine so it behaves as documented. Keep the public API (`Engine`, `evaluate`, the error classes). `python3 -m unittest` must keep passing; add regression tests for what you fix.
