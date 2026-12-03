The storefront landing page in index.html is a pile of divs and screen reader users can't make sense of it. Please make it semantic and accessible without changing the visible content much.

What I need:
- header, main and footer landmarks, exactly one h1, headings that don't skip levels
- every image has an alt attribute (meaningful for product photos, empty for purely decorative ones)
- no vague link text like "click here" / "read more"
- viewport meta, and the product grid must collapse to a single column on narrow screens (media query)
- colors exposed as CSS custom properties on :root: --color-bg, --color-text, --color-link (text and link at least 4.5:1 on the background), used via var() in the stylesheet
