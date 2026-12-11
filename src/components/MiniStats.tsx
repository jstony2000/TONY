import React from 'react';
import { useAppContext } from '../context/AppContext';
import { SHIFT_TYPES, getYearConfig, calculateUnpaidExtrasForYear, safeNum } from '../lib/constants';

interface MiniStatsProps {
  currentDate: Date;
  onOpenConfigTab?: (tab: string) => void;
}

export const MiniStats = ({ currentDate, onOpenConfigTab }: MiniStatsProps) => {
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

  const horasTrabajadas = (diasT * 7.75).toFixed(1);
  const adecTotal = safeNum(conf.adecTotal, 8);
  const bolsa = (safeNum(conf.bolsa, 0) + unpaidExtrasToBolsa).toFixed(1);

  return (
    <div className="grid grid-cols-6 gap-0.5 p-0.5 bg-black border-b border-gray-800 text-center flex-shrink-0 relative">
      <div className="flex flex-col items-center justify-center font-bold border-r border-gray-800 py-1 px-0.5 min-w-0">
        <span className="text-[9px] sm:text-[10px] uppercase text-gray-300 leading-tight truncate w-full">H. TRAB</span>
        <span className="text-[8px] sm:text-[9px] text-gray-400 leading-tight">1720/AÑO</span>
        <span className="text-[11px] sm:text-xs text-white mt-0.5 font-black">{horasTrabajadas}h</span>
      </div>

      <button
        type="button"
        onClick={() => onOpenConfigTab?.('datos')}
        title="Ajustar base de horas extra"
        aria-label={`Horas extra anuales: ${hExtraAnual.toFixed(1)} horas. Pulsar para ajustar`}
        className="flex flex-col items-center justify-center font-bold border-r border-gray-800 bg-[#ff9100]/15 hover:bg-[#ff9100]/25 cursor-pointer transition-colors py-1 px-0.5 min-w-0"
      >
        <span className="text-[9px] sm:text-[10px] uppercase text-[#ff9100] leading-tight truncate w-full">EXTRAS ✎</span>
        <span className="text-[8px] sm:text-[9px] text-gray-400 leading-tight">{year}</span>
        <span className="text-[11px] sm:text-xs text-white mt-0.5 font-black">{hExtraAnual.toFixed(1)}h</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenConfigTab?.('turnos')}
        title="Ver configuración de turnos"
        aria-label={`Días de convenio: ${cConvAnual} de 2 al año`}
        className="flex flex-col items-center justify-center font-bold border-r border-gray-800 bg-[#ffea00]/15 hover:bg-[#ffea00]/25 cursor-pointer transition-colors py-1 px-0.5 min-w-0"
      >
        <span className="text-[9px] sm:text-[10px] uppercase text-[#ffea00] leading-tight truncate w-full">CONV ✎</span>
        <span className="text-[8px] sm:text-[9px] text-gray-400 leading-tight">2/AÑO</span>
        <span className="text-[11px] sm:text-xs text-white mt-0.5 font-black">{cConvAnual}</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenConfigTab?.('datos')}
        title="Ajustar total días ADEC"
        aria-label={`Días de adecuación: ${cAdecAnual} de ${adecTotal}. Pulsar para ajustar`}
        className="flex flex-col items-center justify-center font-bold border-r border-gray-800 bg-[#00b0ff]/15 hover:bg-[#00b0ff]/25 cursor-pointer transition-colors py-1 px-0.5 min-w-0"
      >
        <span className="text-[9px] sm:text-[10px] uppercase text-[#00b0ff] leading-tight truncate w-full">ADEC ✎</span>
        <span className="text-[8px] sm:text-[9px] text-gray-400 leading-tight">{cAdecAnual}/{adecTotal}</span>
        <span className="text-[11px] sm:text-xs text-white mt-0.5 font-black">{cAdecAnual}</span>
      </button>

      <button
        type="button"
        onClick={() => onOpenConfigTab?.('datos')}
        title={conf.sumarExtrasABolsa ? `Base ${safeNum(conf.bolsa, 0).toFixed(1)}h + Extras a bolsa ${unpaidExtrasToBolsa.toFixed(1)}h` : 'Bolsa oficial manual'}
        aria-label={`Bolsa de horas ${year}: ${bolsa} horas. Pulsar para ajustar`}
        className="flex flex-col items-center justify-center font-bold border-r border-gray-800 bg-[#ffd700]/15 hover:bg-[#ffd700]/25 cursor-pointer transition-colors py-1 px-0.5 min-w-0"
      >
        <span className="text-[9px] sm:text-[10px] uppercase text-[#ffd700] leading-tight truncate w-full">BOLSA ✎</span>
        <span className="text-[8px] sm:text-[9px] text-gray-400 leading-tight">{year}</span>
        <span className="text-[11px] sm:text-xs text-white mt-0.5 font-black">{bolsa}h</span>
      </button>

      <div className="flex flex-col items-center justify-center font-bold py-1 px-0.5 min-w-0">
        <span className="text-[9px] sm:text-[10px] uppercase text-[#00e676] leading-tight truncate w-full">VAC</span>
        <span className="text-[8px] sm:text-[9px] text-gray-400 leading-tight">30/AÑO</span>
        <span className="text-[11px] sm:text-xs text-white mt-0.5 font-black">{cVacAnual}</span>
      </div>
    </div>
  );
};
