# 📚 AUIC Book Collector

A Violentmonkey userscript that automates the collection of formatted book content from the AUIC learning platform.

It automatically navigates through book pages and chapters, collects their HTML content, and copies everything as a formatted HTML document that can be pasted into Microsoft Word while preserving formatting such as **bold**, *italic*, and images.

> **Note:** This is an unofficial community-made tool and is not affiliated with, endorsed by, or officially supported by AUIC or Alexandria University.

---
## 🚀 Install

[![Install with Violentmonkey](https://img.shields.io/badge/Install%20with-Violentmonkey-8f5cf6?style=for-the-badge&logo=violentmonkey&logoColor=white)](https://raw.githubusercontent.com/mosmag25/auic-book-collector/main/auic-book-collector.user.js)

## ✨ Features

- Collect one or more chapters automatically.
- Collect all remaining chapters using **ALL** mode.
- Navigate through all pages automatically.
- Pause and resume collection.
- Stop collection at any time while keeping already collected pages.
- Clear collected data and start a new run.
- Adjustable navigation delay.
- Adjustable page-change check interval.
- Adjustable maximum wait time.
- Draggable interface.
- Minimize the interface into a small draggable 📚 button.
- **Copy Collected** — copies the collected content with its HTML formatting and images.
- **Download HTML** — downloads all collected content as a standalone `.html` file that can be opened in Word or any browser.


---

## 🚀 Installation

### 1. Install Violentmonkey

Install the Violentmonkey browser extension for your browser.

### 2. Install the userscript

Open `auic-book-collector.user.js` and click **Raw**.

Violentmonkey should detect the userscript and open the installation page.

Click **Install**.

You can also create a new Violentmonkey script manually and paste the contents of the `.user.js` file.

---

## 📖 Usage

1. Open a book on the AUIC learning platform.
2. Navigate to the chapter and page where you want to start.
3. Open the Book Collector panel.
4. Set the desired chapter limit.
5. Adjust the timing settings if necessary.
6. Click **Start**.
7. The script will collect the current page and continue through the chapter.
8. When the chapter ends, it automatically moves to the next chapter.
9. Use **Pause** if the website becomes slow or starts returning temporary errors.
10. Use **Resume** to continue from the current position.
11. Use **Stop** to safely stop the current collection.
12. After collecting, you can use:
   - **Copy Collected** to copy the collected book content.
   - **Download HTML** to save the collected content as an `.html` file.

### Copying to Microsoft Word

When using **Copy Collected** and pasting into Microsoft Word, choose:

**Keep Source Formatting**

This allows Word to preserve the source formatting as much as possible.

---

## 🔢 Chapter Limit

The chapter limit can be entered directly as a number.

Examples:

* `1` → collect 1 chapter
* `5` → collect 5 chapters
* `20` → collect 20 chapters

The **ALL** button switches the collector to unlimited mode and disables the numeric input.

Click **ALL** again to return to numeric mode.

The script automatically respects the number of chapters actually available in the book.

---

## ⏱️ Timing Settings

### Navigation Delay

Controls how long the script waits before navigating to another page or chapter.

This is the main safety delay intended to reduce the chance of triggering rate limits such as:

`Too Many Requests`

For example:

```text
1000 ms
2000 ms
3000 ms
```

Increase this value if the website becomes unstable or starts returning rate-limit errors.

### Check Interval

Controls how frequently the script checks whether the page or chapter has changed.

This does **not** directly increase requests to the website.

It only controls how frequently the script checks the current page state in the browser.

### Maximum Wait

The maximum amount of time the script waits for a page or chapter transition.

If the expected change does not happen within this time, the collector stops and reports an error instead of waiting indefinitely.

---

## ⏸️ Pause / Resume

The collector can be paused at any time during collection.

This is useful when:

* The website becomes slow
* Temporary errors appear
* The server starts returning rate-limit responses
* You want to temporarily stop navigation

After changing the navigation delay, press **Resume** to continue.

---

## ⏹️ Stop

The **Stop** button safely terminates the current collection run.

Collected pages are not deleted when the collector is stopped.

You can still use **Copy Collected** to copy everything collected before stopping.

Use **Clear** when you want to discard the collected data and start a completely new run.

---

## 📊 Progress

The control panel displays:

```text
Chapter: X / Y
Page: X / Y

Collected chapters: X
Collected pages: X
```

It also displays an approximate overall progress percentage based on the current chapter and page position.

The chapter and page numbers are read directly from the learning platform.

---

## 🧠 How It Works

The script reads the currently rendered book content from the page and stores its HTML.

It then follows this process:

```text
Current Page
     ↓
Save HTML
     ↓
Next Page?
     ├── Yes → Click → Wait for page change
     │                  ↓
     │               Save HTML
     │                  ↓
     │                Repeat
     │
     └── No
          ↓
      Next Chapter?
          ├── Yes → Click → Wait for chapter to load
          │                  ↓
          │             Continue collecting
          │
          └── No → Finished
```

After collection is complete, all stored pages are combined into a complete HTML document and written to the clipboard.

The copied HTML preserves formatting such as:

* **Bold**
* *Italic*
* Images
* Paragraph structure
* Other HTML formatting supported by the original content

---

## 🤖 AI-Assisted Development

**100% AI-assisted project.**

The code was developed interactively with AI, including:

* Debugging
* DOM inspection
* Selector discovery
* Clipboard handling
* Navigation logic
* Timing logic
* UI design
* Pause / Resume behavior
* Progress tracking
* Error handling

The project was developed through iterative testing against the target website.

Human testing and validation were used throughout development to verify that the resulting behavior worked as intended.

---

## ⚠️ Disclaimer

This project is an unofficial community-made tool.

It is not affiliated with, endorsed by, or officially supported by AUIC, Alexandria University, or the operators of the learning platform.

Use this software responsibly and comply with:

* Your institution's policies
* Copyright laws
* The platform's terms of service
* Any other applicable rules and regulations

The author is not responsible for misuse of the software or for any consequences resulting from its use.

---

## 📜 License

This project is licensed under the **GNU General Public License v3.0 or later (GPL-3.0-or-later)**.

You are free to:

* Use the software
* Study the source code
* Modify the software
* Redistribute the software

If you distribute modified versions or derivative works, they must remain under the GPL and the corresponding source code must be made available under the terms of the license.

See the [`LICENSE`](LICENSE) file for the complete license text.

---

## Version History

### 2.0.0
- Updated DOM selectors and navigation logic for the redesigned AUIC portal (**Folio** reader).
- Added semantic HTML conversion for Folio pages (clean headings, paragraphs, bold/italic/underline, RTL/LTR support, and horizontal rules) for better Microsoft Word compatibility.
- Automatically excludes reader watermarks and overlay credits from collected content.
- Added lazy-loaded image waiting (`data-src-state="ready"`) before capturing each page.
- Improved end-of-chapter and end-of-book detection without relying solely on disabled button states.
- Added language-independent navigation selectors and resilient fallbacks.

### 1.2.0
- Added **Download HTML** button.

### 1.1.0
- Added **Minimize** button.

### 1.0.0
- Initial release.
