export const ADMIN_ONBOARDING_START_EVENT = 'finanzapp:start-admin-onboarding';
export const ADMIN_ONBOARDING_STEP_COMPLETED_EVENT = 'finanzapp:admin-onboarding-step-completed';

export const ADMIN_ONBOARDING_COMPLETED_KEY = 'finanzapp.admin-onboarding.completed.v1';
export const ADMIN_ONBOARDING_PROGRESS_KEY = 'finanzapp.admin-onboarding.progress.v1';

export const ADMIN_ONBOARDING_STEP_IDS = [
  'create-user',
  'create-client',
  'create-loan',
  'create-payment',
  'review-reports',
] as const;

export type AdminOnboardingStepId = (typeof ADMIN_ONBOARDING_STEP_IDS)[number];

export type AdminOnboardingStep = {
  id: AdminOnboardingStepId;
  route: string;
  targetId: string;
  title: string;
  description: string;
};

export const ADMIN_ONBOARDING_STEPS: readonly AdminOnboardingStep[] = [
  {
    id: 'create-user',
    route: '/settings',
    targetId: 'create-user',
    title: 'Paso 1: Crear usuario',
    description: 'Desde Gestion de Usuarios, crea un cobrador, inversionista o admin.',
  },
  {
    id: 'create-client',
    route: '/clients',
    targetId: 'create-client',
    title: 'Paso 2: Alta de cliente',
    description: 'Da de alta un cliente con referencias y avales para iniciar su expediente.',
  },
  {
    id: 'create-loan',
    route: '/loans',
    targetId: 'create-loan',
    title: 'Paso 3: Alta de prestamo',
    description: 'Registra un prestamo para activar el seguimiento de capital, interes y vencimiento.',
  },
  {
    id: 'create-payment',
    route: '/payments',
    targetId: 'create-payment',
    title: 'Paso 4: Registrar pago',
    description: 'Captura un pago real para actualizar saldo y estado de cartera.',
  },
  {
    id: 'review-reports',
    route: '/reports',
    targetId: 'review-reports',
    title: 'Paso 5: Revisar reportes',
    description: 'Carga reportes para revisar indicadores operativos y financieros.',
  },
];

const createEmptyProgress = () => {
  return ADMIN_ONBOARDING_STEP_IDS.reduce((acc, stepId) => {
    acc[stepId] = false;
    return acc;
  }, {} as Record<AdminOnboardingStepId, boolean>);
};

export const readAdminOnboardingProgress = (): Record<AdminOnboardingStepId, boolean> => {
  const fallback = createEmptyProgress();

  try {
    const raw = localStorage.getItem(ADMIN_ONBOARDING_PROGRESS_KEY);
    if (!raw) return fallback;

    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;

    for (const stepId of ADMIN_ONBOARDING_STEP_IDS) {
      if (typeof parsed[stepId] === 'boolean') {
        fallback[stepId] = parsed[stepId];
      }
    }

    return fallback;
  } catch {
    return fallback;
  }
};

export const writeAdminOnboardingProgress = (progress: Record<AdminOnboardingStepId, boolean>) => {
  localStorage.setItem(ADMIN_ONBOARDING_PROGRESS_KEY, JSON.stringify(progress));
};

export const isAdminOnboardingCompleted = () => {
  return localStorage.getItem(ADMIN_ONBOARDING_COMPLETED_KEY) === '1';
};

export const markAdminOnboardingCompleted = () => {
  localStorage.setItem(ADMIN_ONBOARDING_COMPLETED_KEY, '1');
};

export const clearAdminOnboardingCompleted = () => {
  localStorage.removeItem(ADMIN_ONBOARDING_COMPLETED_KEY);
};

export const resetAdminOnboardingProgress = () => {
  writeAdminOnboardingProgress(createEmptyProgress());
};

export const markAdminOnboardingStepCompleted = (stepId: AdminOnboardingStepId) => {
  const progress = readAdminOnboardingProgress();
  if (progress[stepId]) return;

  progress[stepId] = true;
  writeAdminOnboardingProgress(progress);

  window.dispatchEvent(
    new CustomEvent(ADMIN_ONBOARDING_STEP_COMPLETED_EVENT, {
      detail: { stepId },
    })
  );
};

export const startAdminOnboarding = (options?: { reset?: boolean }) => {
  window.dispatchEvent(
    new CustomEvent(ADMIN_ONBOARDING_START_EVENT, {
      detail: {
        reset: !!options?.reset,
      },
    })
  );
};
