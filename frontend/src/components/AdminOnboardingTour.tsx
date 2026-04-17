import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ADMIN_ONBOARDING_START_EVENT,
  ADMIN_ONBOARDING_STEP_COMPLETED_EVENT,
  ADMIN_ONBOARDING_STEPS,
  clearAdminOnboardingCompleted,
  isAdminOnboardingCompleted,
  markAdminOnboardingCompleted,
  markAdminOnboardingStepCompleted,
  readAdminOnboardingProgress,
  resetAdminOnboardingProgress,
} from '../services/admin-onboarding';
import type { AdminOnboardingStepId } from '../services/admin-onboarding';

type AdminOnboardingTourProps = {
  role?: 'ADMIN' | 'COBRADOR' | 'INVERSIONISTA';
};

export const AdminOnboardingTour = ({ role }: AdminOnboardingTourProps) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetFound, setTargetFound] = useState(true);
  const [feedback, setFeedback] = useState('');
  const [completedSteps, setCompletedSteps] = useState<Record<AdminOnboardingStepId, boolean>>(() => readAdminOnboardingProgress());
  const highlightedRef = useRef<HTMLElement | null>(null);

  const currentStep = ADMIN_ONBOARDING_STEPS[stepIndex];
  const isAdmin = role === 'ADMIN';
  const currentStepCompleted = completedSteps[currentStep.id];

  const getFirstPendingStepIndex = (progress: Record<AdminOnboardingStepId, boolean>) => {
    const index = ADMIN_ONBOARDING_STEPS.findIndex((step) => !progress[step.id]);
    return index >= 0 ? index : 0;
  };

  const clearHighlight = () => {
    if (!highlightedRef.current) return;
    highlightedRef.current.classList.remove('onboarding-highlight');
    highlightedRef.current = null;
  };

  useEffect(() => {
    if (!isAdmin) return;
    const completed = isAdminOnboardingCompleted();
    if (completed) return;
    const progress = readAdminOnboardingProgress();

    const timer = window.setTimeout(() => {
      setCompletedSteps(progress);
      setTargetFound(true);
      setStepIndex(getFirstPendingStepIndex(progress));
      setIsOpen(true);
    }, 0);

    return () => window.clearTimeout(timer);
  }, [isAdmin]);

  useEffect(() => {
    const handler = (event: Event) => {
      if (!isAdmin) return;

      const customEvent = event as CustomEvent<{ reset?: boolean }>;
      const shouldReset = !!customEvent?.detail?.reset;

      if (shouldReset) {
        clearAdminOnboardingCompleted();
        resetAdminOnboardingProgress();
        setCompletedSteps(readAdminOnboardingProgress());
      } else {
        setCompletedSteps(readAdminOnboardingProgress());
      }

      setFeedback('');
      setTargetFound(true);
      setIsOpen(true);
      setStepIndex(0);
    };

    window.addEventListener(ADMIN_ONBOARDING_START_EVENT, handler as EventListener);
    return () => window.removeEventListener(ADMIN_ONBOARDING_START_EVENT, handler as EventListener);
  }, [isAdmin]);

  useEffect(() => {
    const handler = (event: Event) => {
      const customEvent = event as CustomEvent<{ stepId?: AdminOnboardingStepId }>;
      const completedStepId = customEvent?.detail?.stepId;
      if (!completedStepId) return;

      setCompletedSteps((prev) => ({
        ...prev,
        [completedStepId]: true,
      }));

      if (completedStepId === currentStep.id) {
        setFeedback('Accion validada. Puedes avanzar al siguiente paso.');
      }
    };

    window.addEventListener(ADMIN_ONBOARDING_STEP_COMPLETED_EVENT, handler as EventListener);
    return () => window.removeEventListener(ADMIN_ONBOARDING_STEP_COMPLETED_EVENT, handler as EventListener);
  }, [currentStep.id]);

  useEffect(() => {
    if (!isOpen || !isAdmin) return;
    if (location.pathname !== currentStep.route) {
      navigate(currentStep.route);
    }
  }, [currentStep.route, isAdmin, isOpen, location.pathname, navigate]);

  useEffect(() => {
    clearHighlight();

    if (!isOpen || !isAdmin || location.pathname !== currentStep.route) return;

    const timer = window.setTimeout(() => {
      const target = document.querySelector(`[data-onboarding-id="${currentStep.targetId}"]`);

      if (target instanceof HTMLElement) {
        const handleTargetClick = () => {
          markAdminOnboardingStepCompleted(currentStep.id);
          setFeedback('Paso validado con click. Ya puedes ir al siguiente.');
        };

        target.classList.add('onboarding-highlight');
        target.addEventListener('click', handleTargetClick, { once: true });
        target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        highlightedRef.current = target;
        (highlightedRef.current as HTMLElement & { __onboardingClickHandler?: () => void }).__onboardingClickHandler = handleTargetClick;
        setTargetFound(true);
      } else {
        setTargetFound(false);
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      if (highlightedRef.current) {
        const target = highlightedRef.current as HTMLElement & { __onboardingClickHandler?: () => void };
        if (target.__onboardingClickHandler) {
          target.removeEventListener('click', target.__onboardingClickHandler);
          delete target.__onboardingClickHandler;
        }
      }
      clearHighlight();
    };
  }, [currentStep.id, currentStep.route, currentStep.targetId, isAdmin, isOpen, location.pathname]);

  useEffect(() => {
    return () => clearHighlight();
  }, []);

  const closeAndMarkComplete = () => {
    markAdminOnboardingCompleted();
    clearHighlight();
    setFeedback('');
    setIsOpen(false);
  };

  const nextLabel = useMemo(() => {
    if (stepIndex === ADMIN_ONBOARDING_STEPS.length - 1) return 'Finalizar tour';
    return 'Siguiente paso';
  }, [stepIndex]);

  const goNext = () => {
    if (!currentStepCompleted) {
      setFeedback('Haz click en el boton resaltado para habilitar este paso.');
      return;
    }

    setFeedback('');

    if (stepIndex < ADMIN_ONBOARDING_STEPS.length - 1) {
      setStepIndex((prev) => prev + 1);
      return;
    }

    closeAndMarkComplete();
  };

  const goPrev = () => {
    if (stepIndex === 0) return;
    setFeedback('');
    setStepIndex((prev) => prev - 1);
  };

  if (!isAdmin || !isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 bg-gray-950/45 z-60" aria-hidden="true" />

      <aside
        className="fixed right-4 bottom-4 w-full max-w-md bg-white border border-gray-200 rounded-2xl shadow-2xl p-4 z-80 animate-slide-down"
        role="dialog"
        aria-label="Tour guiado para administradores"
      >
        <p className="text-xs text-gray-500">Tour guiado de primer uso</p>
        <h3 className="text-base font-semibold text-gray-900 mt-1">{currentStep.title}</h3>
        <p className="text-sm text-gray-600 mt-2">{currentStep.description}</p>

        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-1">
          {ADMIN_ONBOARDING_STEPS.map((step, index) => (
            <p key={step.id} className={`text-[11px] ${completedSteps[step.id] ? 'text-green-700' : 'text-gray-500'}`}>
              {completedSteps[step.id] ? 'OK' : 'PEND'} {index + 1}. {step.title.replace(/^Paso \d+:\s*/, '')}
            </p>
          ))}
        </div>

        {!targetFound && location.pathname === currentStep.route && (
          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1.5 mt-3">
            No se encontro el elemento visual de este paso, pero puedes continuar con el tour.
          </p>
        )}

        {feedback && (
          <p className={`text-xs rounded-lg px-2 py-1.5 mt-3 ${currentStepCompleted ? 'text-green-700 bg-green-50 border border-green-200' : 'text-amber-700 bg-amber-50 border border-amber-200'}`}>
            {feedback}
          </p>
        )}

        <div className="mt-4">
          <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-accent-500 transition-all duration-300"
              style={{ width: `${((stepIndex + 1) / ADMIN_ONBOARDING_STEPS.length) * 100}%` }}
            />
          </div>
          <p className="text-xs text-gray-500 mt-1">Paso {stepIndex + 1} de {ADMIN_ONBOARDING_STEPS.length}</p>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={closeAndMarkComplete}
            className="text-xs text-gray-500 hover:text-gray-700"
          >
            Omitir tour
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={goPrev}
              disabled={stepIndex === 0}
              className="px-3 py-1.5 text-xs rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Anterior
            </button>
            <button
              type="button"
              onClick={goNext}
              className={`px-3 py-1.5 text-xs rounded-lg ${currentStepCompleted ? 'bg-gray-900 text-white hover:bg-gray-800' : 'bg-gray-300 text-gray-500 cursor-not-allowed'}`}
            >
              {nextLabel}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
