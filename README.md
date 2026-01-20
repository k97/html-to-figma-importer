# HTML to Figma Importer

A Figma plugin that converts HTML files into Figma designs with full styling support, Auto Layout conversion, and real-time progress tracking.

![Plugin Preview](assets/cover.png)

## Features

- **Drag & Drop Import** - Simply drag and drop HTML files into the plugin
- **URL Import** - Fetch HTML directly from any public URL
- **CSS to Figma Styling** - Preserves colors, typography, spacing, and borders
- **Flexbox to Auto Layout** - Automatically converts CSS flexbox to Figma Auto Layout
- **Real-time Progress** - Visual progress tracking with detailed logs
- **Non-blocking Errors** - Warnings don't stop conversion; see all issues in the log panel
- **100% Local Processing** - No data sent to external servers

## Installation

### From Figma Community
1. Visit the [HTML to Figma Importer](https://www.figma.com/community/plugin/XXX) page
2. Click "Install"
3. Access the plugin from Plugins menu in Figma

### For Development
1. Clone this repository:
   ```bash
   git clone https://github.com/yourusername/html-to-figma-importer.git
   cd html-to-figma-importer
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Build the plugin:
   ```bash
   npm run build
   ```

4. In Figma Desktop:
   - Go to Plugins → Development → Import plugin from manifest
   - Select the `manifest.json` file from this project

## Usage

### Drag & Drop
1. Open the plugin in Figma
2. Drag an HTML file onto the drop zone
3. Configure options (optional)
4. Click "Convert to Figma"

### URL Import
1. Open the plugin in Figma
2. Enter a URL in the input field
3. Click "Fetch"
4. The conversion starts automatically

### Options
- **Convert Flexbox to Auto Layout** - Maps CSS flexbox properties to Figma Auto Layout
- **Create Text Styles** - Creates Figma text styles from CSS typography (coming soon)
- **Create Components** - Converts repeated elements to components (coming soon)

## Supported CSS Properties

### Layout
- `display: flex` → Auto Layout
- `flex-direction` → Layout direction
- `justify-content` → Primary axis alignment
- `align-items` → Counter axis alignment
- `gap`, `row-gap`, `column-gap` → Item spacing
- `padding` → Frame padding

### Dimensions
- `width`, `height` → Node dimensions
- `min-width`, `max-width` → Size constraints
- `min-height`, `max-height` → Size constraints

### Typography
- `font-family` → Font family (with fallback)
- `font-size` → Font size
- `font-weight` → Font weight/style
- `font-style` → Italic
- `line-height` → Line height
- `letter-spacing` → Letter spacing
- `text-align` → Horizontal alignment
- `text-decoration` → Underline, strikethrough
- `text-transform` → Uppercase, lowercase, capitalize
- `color` → Text fill color

### Colors & Backgrounds
- `background-color` → Fill
- `color` → Text color
- Supports: hex, rgb, rgba, hsl, hsla, named colors

### Borders
- `border` → Stroke
- `border-width` → Stroke weight
- `border-color` → Stroke color
- `border-radius` → Corner radius

### Effects
- `opacity` → Node opacity
- `box-shadow` → Drop shadow

## Development

### Scripts
```bash
# Build for production
npm run build

# Watch mode for development
npm run watch

# Type checking
npm run typecheck

# Clean build directory
npm run clean
```

### Project Structure
```
html-to-figma-importer/
├── src/
│   ├── code.ts          # Main plugin code (Figma side)
│   ├── types/           # TypeScript type definitions
│   ├── core/            # Core conversion modules
│   │   ├── parser.ts    # HTML parsing
│   │   ├── styles.ts    # Style extraction
│   │   ├── nodes.ts     # Figma node creation
│   │   ├── applicator.ts # Style application
│   │   └── layout.ts    # Auto Layout conversion
│   ├── utils/           # Utility functions
│   │   ├── logger.ts    # Logging system
│   │   └── colors.ts    # Color parsing
│   └── ui/              # Plugin UI
│       ├── ui.html      # UI markup
│       ├── ui.css       # UI styles
│       └── ui.ts        # UI logic
├── examples/            # Example HTML files
├── dist/               # Built files
├── manifest.json       # Figma plugin manifest
└── package.json
```

### Architecture

The plugin follows a modular architecture:

1. **Parser** - Converts HTML string to structured tree using DOMParser
2. **Style Extractor** - Extracts and computes CSS styles from inline and style tags
3. **Node Factory** - Creates appropriate Figma nodes from parsed elements
4. **Style Applicator** - Applies extracted styles to Figma nodes
5. **Layout Engine** - Converts CSS flexbox to Figma Auto Layout
6. **Logger** - Centralized logging with progress tracking

## Contributing

Contributions are welcome! Please read our [Contributing Guidelines](CONTRIBUTING.md) first.

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/amazing-feature`
3. Commit your changes: `git commit -m 'Add amazing feature'`
4. Push to the branch: `git push origin feature/amazing-feature`
5. Open a Pull Request

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Acknowledgments

- Inspired by [html.to.design](https://html.to.design) by divRIOTS
- Built with the [Figma Plugin API](https://www.figma.com/plugin-docs/)

## Support

- [Report a bug](https://github.com/yourusername/html-to-figma-importer/issues/new?template=bug_report.md)
- [Request a feature](https://github.com/yourusername/html-to-figma-importer/issues/new?template=feature_request.md)
- [Discussions](https://github.com/yourusername/html-to-figma-importer/discussions)
