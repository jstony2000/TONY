import React from 'react';
import { useAppContext } from '../context/AppContext';
import { SHIFT_TYPES } from '../lib/constants';
import { ChevronRight, ReceiptText } from 'lucide-react';

interface SummaryPanelProps {
  currentDate: Date;
  onOpenPayroll?: () => void;
}

export const SummaryPanel = ({ currentDate, onOpenPayroll }: SummaryPanelProps) => {
  const { state } = useAppContext();
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  let cT = 0, cN = 0, cF = 0;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  for (let d = 1; d <= daysInMonth; d++) {
    const k = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const est = state.data[k] || 0;
    if (est === SHIFT_TYPES.NOCHE) {
      cN++;
      cT++;
    } else if (est === SHIFT_TYPES.FESTIVO) {
      cN++;
      cF++;
      cT++;
    } else if (est === SHIFT_TYPES.DIA) {
      cT++;
    }
  }

  const libres = daysInMonth - cT;

  return (
    <button
      type="button"
      onClick={onOpenPayroll}
      title="Ver recibo simulado de nómina del mes"
      aria-label={`Resumen del mes: ${cT} días trabajados, ${cN} noches, ${cF} festivos, ${libres} libres. Pulsar para ver el recibo de nómina del mes`}
      className="w-full bg-[#111] hover:bg-[#191919] active:bg-[#222] transition-colors cursor-pointer border-t border-gray-700 px-3 pt-1.5 pb-[calc(env(safe-area-inset-bottom,0px)+8px)] shrink-0 flex flex-col gap-1 text-center"
    >
      <div className="w-full grid grid-cols-4 gap-2">
        <div className="flex flex-col items-center justify-center">
          <span className="text-[10px] text-gray-300 uppercase font-black leading-tight">TRABAJADOS</span>
          <span className="text-lg sm:text-xl font-black text-white leading-tight mt-0.5">{cT}</span>
        </div>
        <div className="flex flex-col items-center justify-center">
          <span className="text-[10px] text-[#64b5f6] uppercase font-black leading-tight">NOCHES</span>
          <span className="text-lg sm:text-xl font-black text-white leading-tight mt-0.5">{cN}</span>
        </div>
        <div className="flex flex-col items-center justify-center">
          <span className="text-[10px] text-[#ff5252] uppercase font-black leading-tight">FESTIVOS</span>
          <span className="text-lg sm:text-xl font-black text-white leading-tight mt-0.5">{cF}</span>
        </div>
        <div className="flex flex-col items-center justify-center">
          <span className="text-[10px] text-gray-300 uppercase font-black leading-tight">LIBRES</span>
          <span className="text-lg sm:text-xl font-black text-white leading-tight mt-0.5">{libres}</span>
        </div>
      </div>

      <div className="w-full flex items-center justify-center gap-1.5 pt-1 border-t border-gray-800/90 text-[11px] font-bold text-[#64b5f6]">
        <ReceiptText size={13} aria-hidden="true" />
        <span>Ver recibo del mes</span>
        <ChevronRight size={14} aria-hidden="true" />
      </div>
    </button>
  );
};
