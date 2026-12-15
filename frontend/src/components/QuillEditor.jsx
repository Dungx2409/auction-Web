import { useEffect, useRef } from 'react';
import Quill from 'quill';

const DEFAULT_TOOLBAR = [
  [{ header: [2, 3, false] }],
  ['bold', 'italic', 'underline', 'strike'],
  [{ list: 'ordered' }, { list: 'bullet' }],
  ['blockquote', 'link'],
  ['clean'],
];

function normalizeHtml(html) {
  if (!html || html === '<p><br></p>') return '';
  return html;
}

export function QuillEditor({
  value = '',
  onChange,
  placeholder = 'Nhập mô tả chi tiết sản phẩm...',
  minHeight = 180,
  readOnly = false,
  className = '',
}) {
  const hostRef = useRef(null);
  const quillRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const lastHtmlRef = useRef(normalizeHtml(value));

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    // Clear host before initializing (protects against React 19 StrictMode double mount)
    host.innerHTML = '';
    const editorEl = document.createElement('div');
    host.appendChild(editorEl);

    const quill = new Quill(editorEl, {
      theme: 'snow',
      placeholder,
      readOnly,
      modules: {
        toolbar: readOnly ? false : DEFAULT_TOOLBAR,
      },
    });

    quill.root.style.minHeight = `${minHeight}px`;

    if (value) {
      quill.clipboard.dangerouslyPasteHTML(value);
      lastHtmlRef.current = normalizeHtml(quill.root.innerHTML);
    } else {
      lastHtmlRef.current = '';
    }

    const handleTextChange = () => {
      const nextHtml = normalizeHtml(quill.root.innerHTML);
      if (nextHtml === lastHtmlRef.current) return;
      lastHtmlRef.current = nextHtml;
      if (typeof onChangeRef.current === 'function') {
        onChangeRef.current(nextHtml);
      }
    };

    quill.on('text-change', handleTextChange);
    quillRef.current = quill;

    return () => {
      quill.off('text-change', handleTextChange);
      quillRef.current = null;
      host.innerHTML = '';
    };
    // Intentionally initialize once per mount/readOnly/placeholder change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeholder, readOnly]);

  useEffect(() => {
    const quill = quillRef.current;
    if (!quill) return;
    quill.root.style.minHeight = `${minHeight}px`;
  }, [minHeight]);

  useEffect(() => {
    const quill = quillRef.current;
    if (!quill) return;
    const normalizedIncoming = normalizeHtml(value);
    if (normalizedIncoming === lastHtmlRef.current) return;

    const selection = quill.getSelection();
    if (!normalizedIncoming) {
      quill.setText('');
    } else {
      quill.clipboard.dangerouslyPasteHTML(normalizedIncoming);
    }
    lastHtmlRef.current = normalizeHtml(quill.root.innerHTML);

    if (selection) {
      const maxIndex = Math.max(0, quill.getLength() - 1);
      quill.setSelection(Math.min(selection.index, maxIndex), 0);
    }
  }, [value]);

  return <div ref={hostRef} className={`atelier-quill-wrapper ${className}`} />;
}

export default QuillEditor;
