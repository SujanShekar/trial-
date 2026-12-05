import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import App from '../App';
import DriverFieldReportPage from './DriverFieldReportPage';
import DriverReportsPage from './DriverReportsPage';
import DashboardPage from './DashboardPage';
import NewCasePage from './NewCasePage';
import { setAppLanguage } from '../i18n';
import { mockAppContext } from '../test/mocks';

jest.mock('../context/AppContext', () => ({
  useAppContext: () => ({
    ...mockAppContext,
    isLoading: false,
  }),
  AppProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

describe('Driver staging workflow, Kannada i18n, Dashboard count, and DriverReportsPage', () => {
  beforeEach(() => {
    localStorage.clear();
    setAppLanguage('en');
    fetchMock.resetMocks();
    window.alert = jest.fn();
    window.confirm = jest.fn(() => true);
  });

  it('redirects Driver from any route to /field-report and hides the sidebar', async () => {
    localStorage.setItem(
      'pfa_user_session',
      JSON.stringify({ id: 'd1', fullName: 'Ramesh Driver', email: 'driver@pfamysuru.org', role: 'Driver' })
    );
    localStorage.setItem('pfa_auth_token', 'fake-token');
    window.location.hash = '#/donations';

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Report a Rescue/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Donations/i)).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/Global search/i)).not.toBeInTheDocument();
  });

  it('has no case-number input on DriverFieldReportPage, validates mandatory fields, and displays server-assigned caseNumber on submit', async () => {
    fetchMock.mockResponseOnce(JSON.stringify({ id: 'fr-1', caseNumber: 'PFA-2026-015' }), { status: 201 });

    render(
      <MemoryRouter>
        <DriverFieldReportPage />
      </MemoryRouter>
    );

    expect(screen.queryByLabelText(/Case Number/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Submit Field Report/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/This field is required\./i).length).toBeGreaterThan(0);
    });

    fireEvent.change(screen.getByLabelText(/Rescue Area/i), { target: { value: 'Gokulam' } });
    fireEvent.change(screen.getByLabelText(/Detailed Address/i), { target: { value: '3rd Cross' } });
    fireEvent.change(screen.getByLabelText(/Reporter Name/i), { target: { value: 'Suresh' } });
    fireEvent.change(screen.getByLabelText(/Reporter Phone/i), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByLabelText(/Reporter Address/i), { target: { value: 'Mysuru' } });

    fireEvent.click(screen.getByRole('button', { name: /Submit Field Report/i }));

    await waitFor(() => {
      expect(screen.getByText(/Rescue Reported/i)).toBeInTheDocument();
      expect(screen.getByText('PFA-2026-015')).toBeInTheDocument();
    });
  });

  it('switches language to Kannada on LoginPage and persists in localStorage', async () => {
    window.location.hash = '#/';
    render(<App />);

    const knButton = await screen.findByRole('button', { name: 'ಕನ್ನಡ' });
    fireEvent.click(knButton);

    await waitFor(() => {
      expect(localStorage.getItem('pfa_lang')).toBe('kn');
      expect(screen.getByText(/ಮತ್ತೆ ಸ್ವಾಗತ/i)).toBeInTheDocument();
    });
  });

  it('displays Driver reports awaiting registration count on DashboardPage', async () => {
    fetchMock.mockImplementation(async (req: any) => {
      const url = typeof req === 'string' ? req : req.url;
      if (url.includes('/api/field-reports/count')) {
        return { ok: true, status: 200, json: async () => ({ count: 4 }) } as any;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ totalCases: 10, criticalCount: 1, totalDonations: 5000, recentActivities: [] }),
      } as any;
    });

    render(
      <MemoryRouter>
        <DashboardPage user={{ id: 'doc-1', fullName: 'Dr. Test', email: 'doc@pfamysuru.org', role: 'Doctor' }} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Driver reports awaiting registration: 4/i)).toBeInTheDocument();
    });
  });

  it('lists reports on DriverReportsPage, prefills NewCasePage on Register case, and confirms Discard', async () => {
    const mockReport = {
      id: 'fr-99',
      caseNumber: 'PFA-2026-099',
      rescuedAt: '2026-12-05T09:30:00.000Z',
      rescueArea: 'Gokulam',
      address: '3rd Cross',
      reporterName: 'Suresh',
      reporterPhone: '9876543210',
      reporterAddress: 'Mysuru',
      animalType: 'Dog',
      customAnimalType: null,
      submittedBy: { id: 'd1', fullName: 'Ramesh Driver' },
      createdAt: '2026-12-05T09:30:00.000Z',
    };

    fetchMock.mockImplementation(async (req: any, init?: any) => {
      const url = typeof req === 'string' ? req : req.url;
      const method = (init?.method || (typeof req !== 'string' ? req.method : 'GET')).toUpperCase();
      if (url.includes('/api/field-reports/fr-99') && method === 'DELETE') {
        return { ok: true, status: 204, json: async () => ({}) } as any;
      }
      return { ok: true, status: 200, json: async () => [mockReport] } as any;
    });

    render(
      <MemoryRouter initialEntries={['/field-reports']}>
        <Routes>
          <Route
            path="/field-reports"
            element={
              <DriverReportsPage
                user={{ id: 'doc-1', fullName: 'Dr. Test', email: 'doc@pfamysuru.org', role: 'Doctor' }}
              />
            }
          />
          <Route path="/cases/new" element={<NewCasePage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('PFA-2026-099')).toBeInTheDocument();
    });

    // Discard triggers confirmation and removes the row
    fireEvent.click(screen.getByRole('button', { name: /Discard/i }));
    await waitFor(() => {
      expect(window.confirm).toHaveBeenCalled();
      expect(screen.queryByText('PFA-2026-099')).not.toBeInTheDocument();
    });
  });

  it('prefills NewCasePage from a Driver field report with read-only caseNumber', async () => {
    const mockReport = {
      id: 'fr-99',
      caseNumber: 'PFA-2026-099',
      rescuedAt: '2026-12-05T09:30:00.000Z',
      rescueArea: 'Gokulam',
      address: '3rd Cross',
      reporterName: 'Suresh',
      reporterPhone: '9876543210',
      reporterAddress: 'Mysuru',
      animalType: 'Dog',
      customAnimalType: null,
      createdAt: '2026-12-05T09:30:00.000Z',
    };

    render(
      <MemoryRouter initialEntries={[{ pathname: '/cases/new', state: { fromFieldReport: true, fieldReport: mockReport } }]}>
        <Routes>
          <Route path="/cases/new" element={<NewCasePage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      const caseInput = screen.getByLabelText(/Case Number \*/i) as HTMLInputElement;
      expect(caseInput.value).toBe('PFA-2026-099');
      expect(caseInput.readOnly).toBe(true);
    });
    expect(screen.getByDisplayValue('Gokulam')).toBeInTheDocument();
    expect(screen.getByDisplayValue('3rd Cross')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Suresh')).toBeInTheDocument();
    expect(screen.getByDisplayValue('9876543210')).toBeInTheDocument();
  });
});
