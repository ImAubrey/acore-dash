import { useState } from 'react';
import { formatJson } from '../../dashboardShared';
import { useDialogState } from '../common/useDialogState';

// For pages opened over plain HTTP, where browsers offer no clipboard API.
const copyWithSelection = (value) => {
  const field = document.createElement('textarea');
  field.value = value;
  field.setAttribute('readonly', 'readonly');
  field.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0';
  document.body.appendChild(field);
  field.focus();
  field.select();
  const copied = document.execCommand('copy');
  field.remove();
  return copied;
};

export function useInfoDialog() {
  const dialog = useDialogState();
  const [status, setStatus] = useState('');

  const openInfoModal = (title, payload) => {
    setStatus('');
    dialog.show({ title: String(title || 'Info'), text: formatJson(payload) });
  };

  const copy = async () => {
    const text = dialog.data?.text;
    if (!text) return;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else if (!copyWithSelection(text)) throw new Error('the browser refused it.');
      setStatus('Copied.');
    } catch (err) {
      setStatus(`Copy failed: ${err.message}`);
    }
  };

  return { info: { ...dialog, status, copy }, openInfoModal };
}
