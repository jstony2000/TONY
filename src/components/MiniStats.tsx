import React from 'react';
import { useAppContext } from '../context/AppContext';
import { SHIFT_TYPES, getYearConfig, calculateUnpaidExtrasForYear, safeNum, formatDecimalES } from '../lib/constants';
import { Pencil } from 'lucide-react';

interface MiniStatsProps {
  currentDate: Date;
  onOpenConfigTab?: (tab: string) => void;
  onOpenHelp?: () => void;
}

export const MiniStats = ({ currentDate, onOpenConfigTab, onOpenHelp }: MiniStatsProps) => {
  const { state } = useAppContext();
  const year = currentDate.getFullYear();
  const yearPrefix = `${year}-`;
  
  let diasT = 0, cVacAnual = 0, cConvAnual = 0, cAdecAnual = 0;
  
  Object.entries(state.data).forEach(([k, est]) => {
    if (k.startsWith(yearPrefix)) {
      if (est === SHIFT_TYPES.NOCHE || est === SHIFT_TYPES.FESTIVO || est === SHIFT_TYPES.DIA) diasT++;
      if (est === SHIFT_TYPES.VACACIONES) cVacAnual++;
      if (est === SHIFT_TYPES.CONVENIO) cConvAnual++;
      if (est === SHIFT_TYPES.ADECUACION) cAdecAnual++;
    }
  });

  const conf = getYearConfig(state.config, year);
  let hExtraAnual = safeNum(conf.extraBase, 0);
  
  Object.entries(state.extras).forEach(([k, val]) => {
    if (k.startsWith(yearPrefix)) hExtraAnual += safeNum(val, 0);
  });

  const unpaidExtrasToBolsa = conf.sumarExtrasABolsa
    ? calculateUnpaidExtrasForYear(year, state.extras, conf)
    : 0;

  const horasTrabajadas = formatDecimalES(diasT * 7.75, 1, 1);
  const hExtraStr = formatDecimalES(hExtraAnual, 1, 1);
  const adecTotal = safeNum(conf.adecTotal, 0);
  const bolsa = formatDecimalES(safeNum(conf.bolsa, 0) + unpaidExtrasToBolsa, 1, 1);

  return (
    <div className="grid grid-cols-6 gap-0.5 p-0.5 bg-black border-b border-gray-800 text-center flex-shrink-0 relative">
      <button
        type="button"
        onClick={onOpenHelp}
        title="Horas trabajadas en el año (7,75 h por turno). Pulsa para ver el glosario"
        aria-label={`Horas trabajadas en ${year}: ${horasTrabajadas} horas de 1.720 orientativas al año. Pulsa para abrir el glosario`}
        className="flex flex-col items-center justify-center font-bold border-r border-gray-800 hover:bg-gray-900 cursor-pointer py-1.5 px-0.5 min-w-0 min-h-[48px]"
      >
        <span className="text-[10px] sm:text-[11px] uppercase text-gray-200 leading-tight truncate w-full">H. TRAB</span>
        <span className="text-[9px] sm:text-[10px] text-gray-300 leading-tight">1.720/AÑO</span>
        <span className="text-xs sm:text-[13px] text-white mt-0.5 font-black">{horasTrabajadas}h</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenConfigTab?.('datos')}
        title="Horas extra anuales. Pulsa para ajustar la base arrastrada en Datos"
        aria-label={`Horas extra anuales en ${year}: ${hExtraStr} horas. Pulsar para ajustar`}
        className="flex flex-col items-center justify-center font-bold border-r border-gray-800 bg-[#ff9100]/15 hover:bg-[#ff9100]/25 cursor-pointer transition-colors py-1.5 px-0.5 min-w-0 min-h-[48px]"
      >
        <span className="text-[10px] sm:text-[11px] uppercase text-[#ffab40] leading-tight inline-flex items-center justify-center gap-0.5 w-full truncate">
          <span>EXTRAS</span>
          <Pencil size={10} className="shrink-0" aria-hidden="true" />
        </span>
        <span className="text-[9px] sm:text-[10px] text-gray-300 leading-tight">{year}</span>
        <span className="text-xs sm:text-[13px] text-white mt-0.5 font-black">{hExtraStr}h</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenConfigTab?.('turnos')}
        title="Días de convenio disfrutados en el año. Pulsa para gestionar turnos"
        aria-label={`Días de convenio en ${year}: ${cConvAnual} de 2 al año. Pulsar para gestionar turnos`}
        className="flex flex-col items-center justify-center font-bold border-r border-gray-800 bg-[#ffea00]/15 hover:bg-[#ffea00]/25 cursor-pointer transition-colors py-1.5 px-0.5 min-w-0 min-h-[48px]"
      >
        <span className="text-[10px] sm:text-[11px] uppercase text-[#fff176] leading-tight inline-flex items-center justify-center gap-0.5 w-full truncate">
          <span>CONV</span>
          <Pencil size={10} className="shrink-0" aria-hidden="true" />
        </span>
        <span className="text-[9px] sm:text-[10px] text-gray-300 leading-tight">2/AÑO</span>
        <span className="text-xs sm:text-[13px] text-white mt-0.5 font-black">{cConvAnual}</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenConfigTab?.('datos')}
        title="Días de adecuación disfrutados frente al saldo anual. Pulsa para ajustar"
        aria-label={`Días de adecuación en ${year}: ${cAdecAnual} de ${adecTotal}. Pulsar para ajustar`}
        className="flex flex-col items-center justify-center font-bold border-r border-gray-800 bg-[#00b0ff]/15 hover:bg-[#00b0ff]/25 cursor-pointer transition-colors py-1.5 px-0.5 min-w-0 min-h-[48px]"
      >
        <span className="text-[10px] sm:text-[11px] uppercase text-[#40c4ff] leading-tight inline-flex items-center justify-center gap-0.5 w-full truncate">
          <span>ADEC</span>
          <Pencil size={10} className="shrink-0" aria-hidden="true" />
        </span>
        <span className="text-[9px] sm:text-[10px] text-gray-300 leading-tight">{cAdecAnual}/{adecTotal}</span>
        <span className="text-xs sm:text-[13px] text-white mt-0.5 font-black">{cAdecAnual}</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenConfigTab?.('datos')}
        title={conf.sumarExtrasABolsa
          ? `Bolsa de horas: base ${formatDecimalES(conf.bolsa, 1, 1)}h + extras a bolsa ${formatDecimalES(unpaidExtrasToBolsa, 1, 1)}h`
          : 'Bolsa oficial manual. Pulsa para ajustar'}
        aria-label={`Bolsa de horas en ${year}: ${bolsa} horas. Pulsar para ajustar`}
        className="flex flex-col items-center justify-center font-bold border-r border-gray-800 bg-[#ffd700]/15 hover:bg-[#ffd700]/25 cursor-pointer transition-colors py-1.5 px-0.5 min-w-0 min-h-[48px]"
      >
        <span className="text-[10px] sm:text-[11px] uppercase text-[#ffd740] leading-tight inline-flex items-center justify-center gap-0.5 w-full truncate">
          <span>BOLSA</span>
          <Pencil size={10} className="shrink-0" aria-hidden="true" />
        </span>
        <span className="text-[9px] sm:text-[10px] text-gray-300 leading-tight">{year}</span>
        <span className="text-xs sm:text-[13px] text-white mt-0.5 font-black">{bolsa}h</span>
      </button>

      <button
        type="button"
        onClick={onOpenHelp}
        title="Vacaciones disfrutadas en el año (referencia 30 días/año). Pulsa para ver el glosario"
        aria-label={`Vacaciones en ${year}: ${cVacAnual} de 30 días al año. Pulsa para abrir el glosario`}
        className="flex flex-col items-center justify-center font-bold hover:bg-gray-900 cursor-pointer py-1.5 px-0.5 min-w-0 min-h-[48px]"
      >
        <span className="text-[10px] sm:text-[11px] uppercase text-[#69f0ae] leading-tight truncate w-full">VAC</span>
        <span className="text-[9px] sm:text-[10px] text-gray-300 leading-tight">30/AÑO</span>
        <span className="text-xs sm:text-[13px] text-white mt-0.5 font-black">{cVacAnual}</span>
      </button>
    </div>
  );
};
