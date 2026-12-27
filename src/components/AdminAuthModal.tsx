import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Lock, X } from 'lucide-react';

interface AdminAuthModalProps {
  open: boolean;
  accent: string;
  onClose: () => void;
  onSuccess: () => void;
}

const ADMIN_PASSCODE = 'moxy';

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  open,
  accent,
  onClose,
  onSuccess,
}) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password.trim().toLowerCase() === ADMIN_PASSCODE) {
      setPassword('');
      setError(false);
      onSuccess();
      onClose();
    } else {
      setError(true);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#232834]/25 backdrop-blur-xs"
          />
          <motion.form
            onSubmit={handleSubmit}
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className="relative z-10 w-full max-w-xs rounded-3xl bg-[#FBF9F6] p-6 shadow-2xl ring-1 ring-black/8"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[15px] font-medium text-[var(--text-primary)]">
                <Lock className="h-4 w-4" style={{ color: accent }} />
                <span>解锁歌单管理</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer rounded-full p-1 text-[var(--text-secondary)] hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-[12px] leading-relaxed text-[var(--text-secondary)]">
              普通观众端默认隐藏编辑功能。输入管理密码以开启增删改与歌手配置（默认密码：
              <code className="rounded bg-black/5 px-1 text-[11.5px]">moxy</code>）。
            </p>

            <input
              type="password"
              autoFocus
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(false);
              }}
              placeholder="输入管理密码..."
              className="mt-3.5 w-full rounded-xl border border-[var(--hairline-strong)] bg-white px-3.5 py-2 text-[13.5px] focus:border-[var(--accent)] focus:outline-none"
            />

            {error && (
              <p className="mt-1.5 text-[11.5px] text-[#C84B4B]">密码不正确，请重试</p>
            )}

            <button
              type="submit"
              className="mt-4 w-full cursor-pointer rounded-full py-2 text-[13px] font-medium text-white shadow-sm transition-opacity hover:opacity-90"
              style={{ backgroundColor: accent }}
            >
              解锁管理模式
            </button>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
};
