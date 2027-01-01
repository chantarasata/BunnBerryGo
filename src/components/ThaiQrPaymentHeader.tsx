interface ThaiQrPaymentHeaderProps {
  compact?: boolean;
}

export function ThaiQrPaymentHeader({ compact = false }: ThaiQrPaymentHeaderProps) {
  return (
    <div
      className={`w-full bg-[#113d76] text-white select-none ${
        compact ? 'px-2.5 py-2' : 'px-4 py-3'
      }`}
    >
      <div className="flex items-center justify-center gap-2">
        {/* Stylized Thai QR Payment Q Emblem */}
        <svg
          viewBox="0 0 40 40"
          className={compact ? 'w-6 h-6 shrink-0' : 'w-8 h-8 shrink-0'}
          aria-hidden="true"
        >
          <path
            d="M11 4h18a7 7 0 0 1 7 7v17a7 7 0 0 1-7 7h-2l7 4-13-4H11a7 7 0 0 1-7-7V11a7 7 0 0 1 7-7Z"
            fill="#FFFFFF"
          />
          <rect x="8.5" y="8.5" width="9" height="9" rx="2" fill="#113d76" />
          <rect x="22.5" y="8.5" width="9" height="9" rx="2" fill="#113d76" />
          <rect x="8.5" y="21.5" width="9" height="9" rx="2" fill="#113d76" />
          <path d="M22.5 21.5h9L34 32l-11.5-3.5v-7Z" fill="#00A79D" />
          <rect x="14.5" y="14.5" width="11" height="11" rx="2" fill="#FFFFFF" />
          <rect x="17" y="17" width="6" height="6" rx="1" fill="#113d76" />
        </svg>

        <div className="leading-none text-left">
          <p
            className={`font-bold tracking-wider ${
              compact ? 'text-[10px]' : 'text-[13px]'
            }`}
          >
            THAI QR
          </p>
          <p
            className={`font-bold tracking-wider ${
              compact ? 'text-[9px] mt-0.5' : 'text-[11px] mt-0.5'
            }`}
          >
            PAYMENT
          </p>
        </div>
      </div>

      <p
        className={`text-center font-semibold tracking-wide text-white/95 border-t border-white/20 ${
          compact ? 'text-[10px] mt-1.5 pt-1' : 'text-sm mt-2.5 pt-1.5'
        }`}
      >
        สแกน เพื่อ จ่าย
      </p>
    </div>
  );
}
