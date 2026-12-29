import { Link, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { EmptyState, PageHeading } from './components/States';
import { buttonVariants } from './components/ui/button';
import { HomePage } from './pages/Home';
import { WikiDetailPage, WikiPage } from './pages/Wiki';
import { AlliesPage } from './pages/Allies';
import { CustomPagePage } from './pages/CustomPage';
import { FormsPage } from './pages/Forms';
import { FormDetailPage } from './pages/FormDetail';
import { AdminPage } from './pages/Admin';
import { SubmissionStatusPage } from './pages/SubmissionStatus';
import { TravelerStatusPage } from './pages/TravelerStatus';
import { CitizenStatusPage } from './pages/CitizenStatus';

function NotFoundPage() {
  return (
    <div>
      <PageHeading eyebrow="404" title="找不到這個頁面" />
      <EmptyState title="頁面不存在" description="網址可能有誤，或頁面已移除。" />
      <Link to="/" className={`${buttonVariants({ variant: 'outline' })} mt-6`}>
        回到首頁
      </Link>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="wiki" element={<WikiPage />} />
        <Route path="wiki/:id" element={<WikiDetailPage />} />
        <Route path="allies" element={<AlliesPage />} />
        <Route path="p/:slug" element={<CustomPagePage />} />
        <Route path="forms" element={<FormsPage />} />
        <Route path="forms/:slug" element={<FormDetailPage />} />
        <Route path="submissions/:id" element={<SubmissionStatusPage />} />
        <Route path="traveler-status" element={<TravelerStatusPage />} />
        <Route path="citizen-status" element={<CitizenStatusPage />} />
        <Route path="admin" element={<AdminPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
