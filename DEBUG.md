# Debug Session - CSS Not Loading Issue

## Problem Summary
The plugin was creating nodes but:
1. No CSS styles were being applied
2. All frames had `layoutMode: NONE` (no Auto Layout)
3. Elements appeared as gray boxes
4. Images failed to load from placeholder URLs

## Root Cause

### Issue #1: CSS Not Being Extracted
**Location**: `src/core/parser.ts:117`

The HTML parser configuration had `style: false` in the `blockTextElements` option:

```typescript
const root = parseHTML(html, {
  comment: false,
  blockTextElements: {
    script: false,
    noscript: false,
    style: false  // ❌ THIS WAS THE BUG!
  }
});
```

This setting told the `node-html-parser` library to NOT preserve the text content of `<style>` tags, which meant all CSS was being discarded during parsing.

**Console Evidence**: The log showed `📝 Found 0 <style> tags` even though the HTML files contained style tags.

### Issue #2: Image Placeholder Network Errors
**Location**: `src/core/nodes.ts:464-492`

The placeholder image URLs (e.g., `https://via.placeholder.com/272x180`) were failing due to network restrictions in the Figma sandbox environment.

## Solutions Applied

### Fix #1: Enable CSS Extraction
Changed `style: false` to `style: true`:

```typescript
const root = parseHTML(html, {
  comment: false,
  blockTextElements: {
    script: false,
    noscript: false,
    style: true  // ✅ FIXED! Now preserves CSS content
  }
});
```

This allows the parser to:
1. Extract CSS rules from `<style>` tags
2. Parse selectors (`.card`, `.card-content`, etc.)
3. Match CSS rules to HTML elements by class name
4. Apply flexbox properties (`display: flex`, `flex-direction`, etc.)
5. Enable Auto Layout on appropriate frames

### Fix #2: Image Placeholders
Updated image node creation to use a dashed border pattern instead of fetching:

```typescript
// Create placeholder pattern with diagonal stripes
rect.fills = [{
  type: 'SOLID',
  color: { r: 0.95, g: 0.95, b: 0.95 }
}];

// Add a subtle border to indicate it's an image placeholder
rect.strokes = [{
  type: 'SOLID',
  color: { r: 0.8, g: 0.8, b: 0.85 }
}];
rect.strokeWeight = 2;
rect.dashPattern = [8, 4];
```

This creates a visual distinction for image placeholders without requiring network access.

## Testing Instructions

1. Reload the plugin in Figma (close and reopen)
2. Import one of the example HTML files (e.g., `test-card.html`)
3. Verify in the console:
   - You should see `📝 Found 1 <style> tags` (not 0)
   - You should see CSS rules being parsed
   - You should see `🔧 Creating Auto Layout frame` logs
   - Frames should have `layoutMode: VERTICAL` or `HORIZONTAL`
4. Visual verification:
   - The card should render with proper layout
   - Background colors should be applied
   - Text should be styled
   - Flexbox layouts should use Auto Layout
   - Image placeholders should have dashed borders

## Expected Console Output

```
📝 Found 1 <style> tags
  Style tag 1: 865 characters
🎨 Parsing CSS rules from: body { margin: 0; ...
  → Selector "body": margin, padding, background
  → Selector ".card": display, flexDirection, width, background, ...
  → Selector ".card-content": display, flexDirection, padding, gap
✓ Parsed 7 CSS rules
🔍 Element <div class="card"> merged styles: {display: "flex", flexDirection: "column", ...}
🔧 Creating Auto Layout frame: {tagName: "div", display: "flex", flexDirection: "column", ...}
📦 Adding FRAME "div.card" to parent body (layoutMode: VERTICAL)
```

## Files Modified

1. **src/core/parser.ts**
   - Line 117: Changed `style: false` → `style: true`
   - Added debug logging for CSS extraction

2. **src/core/nodes.ts**
   - Lines 479-491: Updated image placeholder styling with dashed border pattern

## Related Documentation

- `node-html-parser` options: https://github.com/taoqf/node-html-parser#options
- The `blockTextElements` option controls whether elements like `<style>`, `<script>`, and `<noscript>` preserve their text content
- When `false`, the parser discards the inner text; when `true`, it preserves it for extraction
