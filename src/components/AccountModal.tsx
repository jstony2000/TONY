import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Button } from './ui/button';
import { useAuth } from '../context/AuthContext';
import { useAppContext } from '../context/AppContext';
import { Cloud, CloudOff, ShieldCheck, LogOut, AlertTriangle, CheckCircle2 } from 'lucide-react';

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({ isOpen, onClose }) => {
  const { user, login, logout } = useAuth();
  const { syncStatus, pendingCloudRestore, confirmCloudRestore, cancelCloudRestore } = useAppContext();
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLogin = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await login();
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        setErrorMsg('No se pudo completar el inicio de sesión con Google.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await logout();
      onClose();
    } catch {
      setErrorMsg('No se pudo cerrar la sesión. Inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRestore = async (mode: 'restore' | 'merge') => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await confirmCloudRestore(mode);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleCancelRestore = async () => {
    setBusy(true);
    try {
      await cancelCloudRestore();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !pendingCloudRestore) onClose(); }}>
      <DialogContent
        showCloseButton={!pendingCloudRestore}
        className="bg-[#1e1e1e] text-white border-gray-700 w-[94vw] sm:max-w-md max-h-[90vh] overflow-y-auto p-5"
      >
        <DialogHeader className="pb-3 border-b border-gray-800">
          <DialogTitle className="flex items-center gap-2 text-lg font-black text-white">
            <ShieldCheck size={20} className="text-[#2979ff] shrink-0" />
            <span>Sincronización y Cuenta</span>
          </DialogTitle>
        </DialogHeader>

        {errorMsg && (
          <div className="bg-red-950/70 border border-red-600 text-red-200 text-xs font-semibold px-3 py-2 rounded">
            {errorMsg}
          </div>
        )}

        {/* Caso 1: Confirmación obligatoria antes de restaurar/sobrescribir datos desde la nube */}
        {pendingCloudRestore ? (
          <div className="space-y-4 text-sm">
            <div className="bg-amber-950/60 border border-amber-500/60 rounded-lg p-3 space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-amber-300">
                <AlertTriangle size={16} className="shrink-0" />
                <span>Confirmar restauración de datos</span>
              </div>
              <p className="text-xs text-gray-200 leading-relaxed">
                Has accedido con <strong className="text-white">{pendingCloudRestore.email}</strong>. Antes de cargar tus datos en este dispositivo, confirma cómo quieres proceder:
              </p>
            </div>

            <div className="bg-[#121212] border border-gray-700 rounded-lg p-3 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-gray-300">Datos encontrados en la nube:</span>
                <span className="font-bold text-[#00e676]">
                  {pendingCloudRestore.cloudTurnCount} días · {pendingCloudRestore.cloudExtrasCount} extras
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-300">Años configurados en nube:</span>
                <span className="font-bold text-white">
                  {pendingCloudRestore.cloudYears.length > 0 ? pendingCloudRestore.cloudYears.join(', ') : 'Ninguno todavía'}
                </span>
              </div>
              <div className="flex justify-between border-t border-gray-800 pt-2">
                <span className="text-gray-300">Datos actuales en este dispositivo:</span>
                <span className="font-bold text-amber-300">
                  {pendingCloudRestore.localTurnCount} días · {pendingCloudRestore.localExtrasCount} extras
                </span>
              </div>
            </div>

            <p className="text-xs text-gray-300 leading-relaxed">
              Si eliges <strong>Restaurar de la nube</strong>, los datos actuales de este navegador se sustituirán por los de tu cuenta.
            </p>

            <div className="flex flex-col gap-2">
              <Button
                type="button"
                disabled={busy}
                onClick={() => handleConfirmRestore('restore')}
                className="w-full min-h-[44px] bg-[#2979ff] hover:bg-blue-600 text-white font-bold"
              >
                {busy ? 'Sincronizando...' : 'Restaurar datos de la nube'}
              </Button>

              {pendingCloudRestore.hasLocalChanges && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => handleConfirmRestore('merge')}
                  className="w-full min-h-[44px] bg-[#00e676] hover:bg-green-500 text-black font-bold"
                >
                  Fusionar cambios locales con la nube
                </Button>
              )}

              <Button
                type="button"
                disabled={busy}
                onClick={handleCancelRestore}
                variant="secondary"
                className="w-full min-h-[44px] bg-gray-800 hover:bg-gray-700 text-gray-100 border border-gray-600 font-bold"
              >
                Cancelar y cerrar sesión
              </Button>
            </div>
          </div>
        ) : !user ? (
          /* Caso 2: Sin sesión iniciada — transparencia antes de abrir el login */
          <div className="space-y-4 text-sm">
            <div className="bg-[#121212] border border-gray-700 rounded-lg p-3.5 space-y-2.5 text-xs text-gray-200 leading-relaxed">
              <p className="font-bold text-white text-sm">Uso 100 % local por defecto</p>
              <p>
                No necesitas iniciar sesión para usar la app: sin cuenta, tus turnos y parámetros se guardan únicamente en este navegador.
              </p>
              <div className="border-t border-gray-800 pt-2 space-y-1.5">
                <p><strong className="text-[#2979ff]">Proveedor:</strong> Google Sign-In y Firebase Firestore.</p>
                <p><strong className="text-[#2979ff]">Datos sincronizados:</strong> calendario de turnos, horas extra, patrón de 42 días y configuración de nómina/precios.</p>
                <p><strong className="text-[#2979ff]">Dónde se guardan:</strong> en tu espacio privado de Firestore vinculado exclusivamente a tu cuenta de Google.</p>
                <p><strong className="text-[#2979ff]">Control:</strong> al iniciar sesión podrás revisar y confirmar antes de restaurar o sobrescribir tus datos locales. Puedes revocar el acceso cuando quieras desde tu cuenta de Google.</p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Button
                type="button"
                disabled={busy}
                onClick={handleLogin}
                className="w-full min-h-[44px] bg-[#2979ff] hover:bg-blue-600 text-white font-bold"
              >
                {busy ? 'Abriendo Google...' : 'Continuar e iniciar sesión con Google'}
              </Button>
              <Button
                type="button"
                onClick={onClose}
                variant="secondary"
                className="w-full min-h-[44px] bg-gray-800 hover:bg-gray-700 text-gray-100 border border-gray-600 font-bold"
              >
                Seguir solo en local
              </Button>
            </div>
          </div>
        ) : (
          /* Caso 3: Sesión activa — mostrar cuenta conectada y botón visible de cerrar sesión */
          <div className="space-y-4 text-sm">
            <div className="bg-[#121212] border border-gray-700 rounded-lg p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-gray-300">
                {syncStatus === 'offline' ? (
                  <CloudOff size={16} className="text-amber-400" />
                ) : (
                  <CheckCircle2 size={16} className="text-[#00e676]" />
                )}
                <span>
                  {syncStatus === 'offline'
                    ? 'Sin conexión (guardado en local)'
                    : syncStatus === 'syncing'
                    ? 'Sincronizando con Firebase...'
                    : 'Cuenta conectada y sincronizada'}
                </span>
              </div>
              <div className="text-sm font-black text-white break-all">{user.email || 'Cuenta de Google'}</div>
              <p className="text-xs text-gray-300 leading-relaxed">
                Tus turnos y parámetros se sincronizan de forma privada con Firebase Firestore. Si estás en un dispositivo compartido, cierra sesión al terminar para borrar los datos locales de este navegador.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <Button
                type="button"
                disabled={busy}
                onClick={handleLogout}
                className="w-full min-h-[44px] bg-red-600 hover:bg-red-700 text-white font-bold flex items-center justify-center gap-2"
              >
                <LogOut size={16} />
                <span>{busy ? 'Cerrando sesión...' : 'Cerrar sesión y limpiar datos locales'}</span>
              </Button>
              <Button
                type="button"
                onClick={onClose}
                variant="secondary"
                className="w-full min-h-[44px] bg-gray-800 hover:bg-gray-700 text-gray-100 border border-gray-600 font-bold"
              >
                Volver al calendario
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
