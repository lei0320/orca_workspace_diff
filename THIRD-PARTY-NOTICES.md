# Third-party notices

This plugin is MIT-licensed (see `LICENSE`). It bundles or inlines the following
third-party work; the original licenses apply to those parts.

## Shiki — `src/vendor/shiki.js`

Syntax highlighting engine. MIT License.

- Source: https://github.com/shikijs/shiki
- Copyright (c) 2021 Pine Wu, (c) 2021 Anthony Fu and the Shiki contributors
- Bundled as a prebuilt, minified ESM file with the `github-light` / `github-dark`
  themes and the languages listed in `src/highlight.ts`. Unmodified.

## jsdiff — `src/vendor/jsdiff.cjs`

Word-level diff (`diffWordsWithSpace`). BSD-3-Clause License.

- Source: https://github.com/kpdecker/jsdiff
- Copyright (c) 2009-2015, Kevin Decker <kpdecker@gmail.com>
- Vendored unchanged (minified dist). Full BSD-3-Clause text:

```text
Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors
   may be used to endorse or promote products derived from this software
   without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## VS Code Codicons — inline SVG paths in `src/panel.html`

Toolbar and list icons; the icon paths are inlined instead of loading an icon
font. CC-BY-4.0 License.

- Source: https://github.com/microsoft/vscode-codicons
- Copyright (c) Microsoft Corporation
- License text: https://creativecommons.org/licenses/by/4.0/legalcode

## GitHub Primer color tokens — `src/panel.html` (CSS variables)

Diff tint and syntax-adjacent colors follow GitHub's Primer diff palette.

- Source: https://github.com/primer/primitives
- MIT License, Copyright (c) GitHub, Inc.
