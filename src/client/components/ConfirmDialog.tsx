import { useEffect, useRef } from 'react';
import { AlertCircle } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  saving: boolean;
  onSaveAndContinue: () => void;
  onDiscard: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  saving,
  onSaveAndContinue,
  onDiscard,
  onCancel,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="confirm-dialog"
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onCancel();
      }}
      onClose={() => {
        if (open && !saving) onCancel();
      }}
    >
      <div className="confirm-icon">
        <AlertCircle size={22} />
      </div>
      <h2>有尚未保存的更改</h2>
      <p>离开前要把刚才的修改保存下来吗？未保存的内容将不会出现在另一台设备上。</p>
      <div className="confirm-actions">
        <button type="button" className="primary-button" onClick={onSaveAndContinue} disabled={saving}>
          {saving ? '正在保存…' : '保存并继续'}
        </button>
        <div className="confirm-secondary-row">
          <button type="button" className="soft-button danger-text-button" onClick={onDiscard} disabled={saving}>
            放弃更改
          </button>
          <button type="button" className="soft-button" onClick={onCancel} disabled={saving}>
            取消
          </button>
        </div>
      </div>
    </dialog>
  );
}
