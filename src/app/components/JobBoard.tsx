import React, { useCallback, useEffect, useState } from 'react';
import { friendlyError, functionError } from '@/lib/errors';
import { plural } from '@/lib/text';
import { tr } from '@/lib/preferences';
import { Req } from './RequiredMark';
import { salaryInPesos } from '@/lib/money';
import { useT } from '@/lib/preferences';
import { createPortal } from 'react-dom';
import { JobAssistant } from './JobAssistant';
import { JobSearch } from './JobSearch';
import { Briefcase, Building2, MapPin, Clock, Banknote, Plus, X, Trash2, Sparkles, Mail, CheckCircle2, XCircle, Hourglass, Globe } from 'lucide-react';
import { toast } from 'sonner';
import { confirmDialog } from './ConfirmDialog';
import { Pagination, usePaged } from './Pagination';
import { supabase } from '@/lib/supabase';
import { LoadingState, ErrorState } from './DataState';
import { PROGRAMS } from '@/lib/programs';
import { courseScopeForRole, fetchMyRecord } from '@/lib/alumni';
import { useLiveReload } from '@/lib/live';

interface JobPosting {
  id: string;
  title: string;
  company: string;
  location: string;
  type: 'full-time' | 'part-time' | 'contract' | 'internship';
  salary?: string;
  description: string;
  requirements: string[];
  postedBy: string;
  postedDate: string;
  contactEmail: string;
  createdBy: string | null;
  program: string | null;
  createdAt: string;
  // Jobs from anyone but Alumni Affairs wait for approval before they go live
  status: 'pending' | 'approved' | 'rejected';
  emailAudience: 'everyone' | 'department' | null;
  reviewNote: string | null;
}

interface JobBoardProps {
  userRole: string;
  userId: string;
  posterName: string;
}

export function JobBoard({ userRole, userId, posterName }: JobBoardProps) {
  const t = useT();
  // AI assistant pop-up: null = closed, '' = empty, otherwise a job's text to explain
  const [assistant, setAssistant] = useState<string | null>(null);
  // Job details filled in by the AI, shown in the Post a Job form for review
  const [postPrefill, setPostPrefill] = useState<Partial<JobFormData> | undefined>();
  const [showPostForm, setShowPostForm] = useState(false);
  const [filterType, setFilterType] = useState<'all' | 'full-time' | 'part-time' | 'contract' | 'internship'>('all');
  const [jobs, setJobs] = useState<JobPosting[]>([]);
  const [sortBy, setSortBy] = useState<'match' | 'newest'>('match');
  const [myProgram, setMyProgram] = useState<string | null>(courseScopeForRole(userRole));

  // Alumni see jobs for their own program first
  useEffect(() => {
    if (userRole !== 'alumni') return;
    fetchMyRecord(userId)
      .then((r) => r && setMyProgram(r.course))
      .catch(() => {});
  }, [userId, userRole]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // Only Alumni Affairs approves jobs and can remove anyone's post
  const isAffairs = userRole === 'admin';
  const [view, setView] = useState<'live' | 'review'>('live');

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('jobs')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      setLoadError(friendlyError(error, 'Could not load the job posts.'));
    } else {
      setLoadError(null);
      setJobs(
        data.map((j) => ({
          id: j.id,
          title: j.title,
          company: j.company,
          location: j.location,
          type: j.type,
          salary: j.salary || undefined,
          description: j.description,
          requirements: j.requirements || [],
          postedBy: j.posted_by,
          postedDate: new Date(j.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
          contactEmail: j.contact_email,
          createdBy: j.created_by,
          // Several programs are shown as "BSIT, BSOA"
          program: j.programs?.length ? j.programs.join(', ') : j.program,
          createdAt: j.created_at,
          // Before the approval update is installed every job counts as approved
          status: j.status || 'approved',
          emailAudience: j.email_audience || null,
          reviewNote: j.review_note || null,
        }))
      );
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  useLiveReload(['jobs'], load);

  const handleDelete = async (id: string) => {
    if (!(await confirmDialog({ title: t('Remove this job posting?'), message: t('It will be removed for everyone.'), confirmLabel: t('Remove'), danger: true }))) return;
    const { data, error } = await supabase.from('jobs').delete().eq('id', id).select('id');
    if (error || !data?.length) {
      toast.error(error ? friendlyError(error, 'Could not delete the job post.') : tr('You can only remove your own job posts.'));
      return;
    }
    setJobs((list) => list.filter((j) => j.id !== id));
    toast.success(t('Job post removed.'));
  };

  const handleApprove = async (job: JobPosting) => {
    const { data, error } = await supabase
      .from('jobs')
      .update({ status: 'approved', reviewed_by: userId, reviewed_at: new Date().toISOString(), review_note: null })
      .eq('id', job.id)
      .select('id');
    if (error || !data?.length) {
      toast.error(error ? friendlyError(error, 'Could not approve the job post.') : t('Could not approve this job.'));
      return;
    }
    // Send the email the poster asked for, now that the job is live
    if (job.emailAudience) {
      const { data: mail, error: mailError } = await supabase.functions.invoke('notify-job', {
        body: { jobId: job.id, audience: job.emailAudience },
      });
      if (mailError) toast.warning(`${t('Job approved, but the email could not be sent.')} ${await functionError(mailError)}`, { duration: 10000 });
      else toast.success(t(plural(mail?.sent ?? 0, 'Job approved and emailed to {n} person.', 'Job approved and emailed to {n} people.'), { n: mail?.sent ?? 0 }));
    } else {
      toast.success(t('Job approved. It is now on the Job Board.'));
    }
    load();
  };

  const handleReject = async (job: JobPosting) => {
    if (!(await confirmDialog({ title: t('Reject this job?'), message: t('It will not appear on the Job Board. The poster will see it was not approved and can remove it.'), confirmLabel: t('Reject'), danger: true }))) return;
    const { error } = await supabase
      .from('jobs')
      .update({ status: 'rejected', reviewed_by: userId, reviewed_at: new Date().toISOString() })
      .eq('id', job.id);
    if (error) {
      toast.error(friendlyError(error, 'Could not reject the job post.'));
      return;
    }
    toast.success(t('Job rejected.'));
    load();
  };

  const liveJobs = jobs.filter((j) => j.status === 'approved');
  const pendingJobs = jobs.filter((j) => j.status === 'pending');
  // A poster's own jobs that are waiting or were not approved
  const mySubmissions = jobs.filter((j) => j.status !== 'approved' && j.createdBy === userId);

  const shown = isAffairs && view === 'review' ? pendingJobs : liveJobs;
  const typeFiltered = filterType === 'all' ? shown : shown.filter((job) => job.type === filterType);
  const matchScore = (j: JobPosting) => (myProgram && splitPrograms(j.program).includes(myProgram) ? 2 : j.program ? 0 : 1);
  const filteredJobs = [...typeFiltered].sort((a, b) =>
    sortBy === 'match' && myProgram
      ? matchScore(b) - matchScore(a) || b.createdAt.localeCompare(a.createdAt)
      : b.createdAt.localeCompare(a.createdAt)
  );

  const paged = usePaged(filteredJobs, 5);

  if (loading) return <LoadingState label={t('Loading job postings...')} />;
  if (loadError) return <ErrorState message={loadError} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row gap-4 items-start md:items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">{t('Job Board')}</h2>
          <p className="text-sm text-muted-foreground mt-1">
            {t(plural(filteredJobs.length, '{n} job opportunity', '{n} job opportunities'), { n: filteredJobs.length })}{myProgram ? ` · ${t('{program} jobs shown first', { program: myProgram })}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        {myProgram && (
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="filter-select">
            <option value="match">{t('Best match')}</option>
            <option value="newest">{t('Newest')}</option>
          </select>
        )}
        <button
          onClick={() => setAssistant('')}
          className="flex items-center gap-2 px-4 py-2 bg-[#f5c400] text-[#002060] font-semibold rounded-lg hover:brightness-95 transition whitespace-nowrap"
        >
          <Sparkles size={18} />
          {t('AI Assistant')}
        </button>
        <button
          onClick={() => { setPostPrefill(undefined); setShowPostForm(true); }}
          className="flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:opacity-90 transition-opacity whitespace-nowrap"
        >
          <Plus size={18} />
          {t('Post a Job')}
        </button>
        </div>
      </div>

      {/* AI Job Assistant pop-up */}
      {assistant !== null && (
        <AssistantModal
          userId={userId}
          seed={assistant}
          program={myProgram || ''}
          onClose={() => setAssistant(null)}
          onPost={(prefill) => {
            setAssistant(null);
            setPostPrefill(prefill);
            setShowPostForm(true);
          }}
        />
      )}

      {/* Post Job Form */}
      {showPostForm && (
        <JobPostingForm
          posterName={posterName}
          needsApproval={userRole === 'alumni'}
          defaultProgram={courseScopeForRole(userRole) || myProgram || ''}
          initial={postPrefill}
          onClose={() => { setShowPostForm(false); setPostPrefill(undefined); }}
          onPosted={() => { setShowPostForm(false); setPostPrefill(undefined); load(); }}
        />
      )}

      {/* Alumni Affairs: switch between live jobs and jobs waiting for approval */}
      {isAffairs && (
        <div className="flex gap-2">
          {(
            [
              ['live', t('Live jobs'), liveJobs.length],
              ['review', t('Waiting for approval'), pendingJobs.length],
            ] as const
          ).map(([value, label, count]) => (
            <button
              key={value}
              onClick={() => setView(value)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition ${
                view === value ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted'
              }`}
            >
              {label}
              <span
                className={`min-w-6 px-1.5 py-0.5 rounded-full text-xs ${
                  value === 'review' && count > 0 ? 'bg-[#f5c400] text-[#002060]' : 'bg-muted text-muted-foreground'
                } ${view === value && value === 'live' ? 'bg-white/20 text-white' : ''}`}
              >
                {count}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Everyone else: their own posts that are waiting or were not approved */}
      {!isAffairs && mySubmissions.length > 0 && (
        <div className="bg-card rounded-2xl shadow-sm p-4 space-y-2">
          <p className="text-sm font-semibold">{t('Your posts waiting for approval')}</p>
          {mySubmissions.map((job) => (
            <div key={job.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-muted/50 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-sm truncate">{job.title}</p>
                <p className="text-xs text-muted-foreground truncate">{job.company}</p>
              </div>
              {job.status === 'pending' ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-full bg-amber-500/10 text-amber-600">
                  <Hourglass size={12} /> {t('Waiting for Alumni Affairs')}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-1 rounded-full bg-red-500/10 text-red-600">
                  <XCircle size={12} /> {t('Not approved')}
                </span>
              )}
              <button onClick={() => handleDelete(job.id)} className="flex items-center gap-1 text-xs text-destructive hover:underline">
                <Trash2 size={13} /> {t('Remove')}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Filter */}
      <div className="bg-card rounded-2xl shadow-sm p-4">
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={() => setFilterType('all')}
            className={`px-4 py-2 rounded-lg text-sm transition-colors ${
              filterType === 'all'
                ? 'bg-primary text-primary-foreground'
                : 'bg-secondary text-secondary-foreground hover:bg-secondary/80'
            }`}
          >
            {t('All Jobs')}
          </button>
          <button
            onClick={() => setFilterType('full-time')}
            className={`px-4 py-2 rounded-lg text-sm transition-colors ${
              filterType === 'full-time'
                ? 'bg-primary text-primary-foreground'
                : 'bg-secondary text-secondary-foreground hover:bg-secondary/80'
            }`}
          >
            {t('Full-time')}
          </button>
          <button
            onClick={() => setFilterType('part-time')}
            className={`px-4 py-2 rounded-lg text-sm transition-colors ${
              filterType === 'part-time'
                ? 'bg-primary text-primary-foreground'
                : 'bg-secondary text-secondary-foreground hover:bg-secondary/80'
            }`}
          >
            {t('Part-time')}
          </button>
          <button
            onClick={() => setFilterType('contract')}
            className={`px-4 py-2 rounded-lg text-sm transition-colors ${
              filterType === 'contract'
                ? 'bg-primary text-primary-foreground'
                : 'bg-secondary text-secondary-foreground hover:bg-secondary/80'
            }`}
          >
            {t('Contract')}
          </button>
          <button
            onClick={() => setFilterType('internship')}
            className={`px-4 py-2 rounded-lg text-sm transition-colors ${
              filterType === 'internship'
                ? 'bg-primary text-primary-foreground'
                : 'bg-secondary text-secondary-foreground hover:bg-secondary/80'
            }`}
          >
            {t('Trainee')}
          </button>
        </div>
      </div>

      {/* Job Listings */}
      <div className="space-y-4">
        {paged.pageItems.map((job) => (
          <JobCard
            key={job.id}
            job={job}
            canDelete={isAffairs || job.createdBy === userId}
            onDelete={() => handleDelete(job.id)}
            review={job.status === 'pending' && isAffairs ? { onApprove: () => handleApprove(job), onReject: () => handleReject(job) } : undefined}
            onExplain={() => setAssistant(jobToText(job))}
          />
        ))}
        <Pagination {...paged} label="jobs" />
        {filteredJobs.length === 0 && (
          <div className="bg-card rounded-2xl shadow-sm p-12 text-center">
            <Briefcase className="mx-auto mb-3 text-muted-foreground/60" size={40} />
            <p className="font-medium">{isAffairs && view === 'review' ? t('No jobs waiting for approval') : t('No job postings yet')}</p>
            {!(isAffairs && view === 'review') && (
              <p className="text-sm text-muted-foreground mt-1">{t('Be the first to share an opportunity with fellow alumni.')}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const jobToText = (j: JobPosting) =>
  [
    `Job title: ${j.title}`,
    `Company: ${j.company}`,
    `Location: ${j.location}`,
    `Type: ${j.type}`,
    j.salary ? `Salary: ${salaryInPesos(j.salary)}` : 'Salary: not stated',
    '',
    j.description,
    '',
    'Requirements:',
    ...j.requirements.map((r) => `- ${r}`),
    '',
    j.contactEmail ? `Contact: ${j.contactEmail}` : '',
  ].join('\n');

function JobCard({
  job,
  canDelete,
  onDelete,
  onExplain,
  review,
}: {
  job: JobPosting;
  canDelete: boolean;
  onDelete: () => void;
  onExplain?: () => void;
  review?: { onApprove: () => void; onReject: () => void };
}) {
  const t = useT();
  const [open, setOpen] = useState(false);

  return (
    <div className="bg-card rounded-2xl shadow-sm p-5 transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-3 mb-2">
        <button type="button" onClick={() => setOpen(true)} className="flex-1 min-w-0 text-left">
          <h3 className="font-semibold text-lg mb-1 truncate hover:text-primary">{job.title}</h3>
          <JobMeta job={job} />
        </button>
        <JobTypeBadge type={job.type} />
      </div>

      {job.salary && (
        <div className="flex items-center gap-1.5 text-sm text-foreground mb-2">
          <Banknote size={16} className="text-muted-foreground" />
          {salaryInPesos(job.salary)}
        </div>
      )}

      <p className="text-sm text-muted-foreground mb-4 line-clamp-2">{job.description}</p>

      {review && (
        <div className="flex flex-wrap items-center gap-2 mb-4 rounded-xl bg-amber-500/10 px-3 py-2.5">
          <span className="text-xs font-medium text-amber-700 flex-1 min-w-40">
            {job.emailAudience
              ? job.emailAudience === 'department' && job.program
                ? t('Will be emailed to the {program} department when approved.', { program: job.program })
                : t('Will be emailed to everyone when approved.')
              : t('No email requested.')}
          </span>
          <button onClick={review.onReject} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold text-red-600 hover:bg-red-500/10">
            <XCircle size={15} /> {t('Reject')}
          </button>
          <button onClick={review.onApprove} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700">
            <CheckCircle2 size={15} /> {t('Approve')}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground min-w-0">
          <Clock size={14} className="shrink-0" />
          <span className="truncate">{t('Posted {date} by {name}', { date: job.postedDate, name: job.postedBy })}</span>
        </div>
        <div className="flex items-center gap-4">
          {canDelete && (
            <button onClick={onDelete} className="flex items-center gap-1 text-xs text-destructive hover:underline">
              <Trash2 size={13} />
              {t('Remove')}
            </button>
          )}
          {onExplain && (
            <button onClick={onExplain} className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
              <Sparkles size={14} /> {t('Explain with AI')}
            </button>
          )}
          <button onClick={() => setOpen(true)} className="text-sm font-semibold text-primary hover:underline">
            {t('View details')}
          </button>
        </div>
      </div>

      {open && <JobDetails job={job} onClose={() => setOpen(false)} onExplain={onExplain} />}
    </div>
  );
}

function JobMeta({ job }: { job: JobPosting }) {
  return (
    <div className="flex items-center gap-2 flex-wrap text-sm text-muted-foreground">
      <span className="flex items-center gap-1.5 min-w-0">
        <Building2 size={16} className="shrink-0" />
        {job.company}
      </span>
      {job.program && (
        <>
          <span>•</span>
          <span className="text-xs font-medium rounded-full bg-primary/10 text-primary px-2 py-0.5">{job.program}</span>
        </>
      )}
      <span>•</span>
      <span className="flex items-center gap-1.5">
        <MapPin size={16} className="shrink-0" />
        {job.location}
      </span>
    </div>
  );
}

/** Full job posting in a pop-up, so the list below never shifts. */
function JobDetails({ job, onClose, onExplain }: { job: JobPosting; onClose: () => void; onExplain?: () => void }) {
  const t = useT();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={job.title}>
      <div className="absolute inset-0 bg-slate-900/40 animate-in fade-in duration-200" onClick={onClose} />
      <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-card rounded-2xl shadow-2xl p-6 space-y-5 animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-bold text-xl">{job.title}</h3>
            <div className="mt-1.5">
              <JobMeta job={job} />
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <JobTypeBadge type={job.type} />
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-muted-foreground hover:bg-muted" aria-label={tr("Close")}>
              <X size={18} />
            </button>
          </div>
        </div>

        {job.salary && (
          <div className="inline-flex items-center gap-1.5 rounded-xl bg-muted/60 px-3 py-2 text-sm font-medium">
            <Banknote size={16} className="text-muted-foreground" />
            {salaryInPesos(job.salary)}
          </div>
        )}

        <div>
          <h4 className="text-sm font-semibold mb-1.5">{t('About the job')}</h4>
          <p className="text-sm leading-relaxed whitespace-pre-wrap">{job.description}</p>
        </div>

        {job.requirements.length > 0 && (
          <div>
            <h4 className="text-sm font-semibold mb-1.5">{t('Requirements')}</h4>
            <ul className="space-y-1.5">
              {job.requirements.map((req, index) => (
                <li key={index} className="text-sm flex items-start gap-2">
                  <span className="text-primary mt-0.5">•</span>
                  {req}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="rounded-xl bg-muted/50 p-4 text-sm">
          <p className="font-semibold mb-0.5">{t('How to apply')}</p>
          {job.contactEmail ? (
            <a href={`mailto:${job.contactEmail}?subject=${encodeURIComponent(`Application: ${job.title}`)}`} className="text-primary hover:underline break-all">
              {job.contactEmail}
            </a>
          ) : (
            <p className="text-muted-foreground">{t('No email given. Follow the instructions in the job description.')}</p>
          )}
          <p className="text-xs text-muted-foreground mt-2">{t('Posted {date} by {name}', { date: job.postedDate, name: job.postedBy })}. {t('Never pay a fee to apply for a job.')}</p>
        </div>

        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
          {onExplain && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onExplain();
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#f5c400] text-[#002060] text-sm font-semibold hover:brightness-95"
            >
              <Sparkles size={16} /> {t('Explain with AI')}
            </button>
          )}
          {job.contactEmail && (
            <a
              href={`mailto:${job.contactEmail}?subject=${encodeURIComponent(`Application: ${job.title}`)}`}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold"
            >
              <Mail size={16} /> {t('Apply by email')}
            </a>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function AssistantModal({
  userId,
  seed,
  program,
  onClose,
  onPost,
}: {
  userId: string;
  seed: string;
  program: string;
  onClose: () => void;
  onPost: (prefill: Partial<JobFormData>) => void;
}) {
  const t = useT();
  // 'explain' = explain a job posting, 'search' = find jobs online
  const [tab, setTab] = useState<'explain' | 'search'>('explain');
  const [explainText, setExplainText] = useState(seed);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-2 sm:p-4" role="dialog" aria-modal="true" aria-label={tr("AI Job Assistant")}>
      <div className="absolute inset-0 bg-slate-900/50 animate-in fade-in duration-200" onClick={onClose} />
      <div className="relative w-full max-w-6xl max-h-[96vh] overflow-y-auto rounded-2xl bg-background shadow-2xl p-3 sm:p-5 animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center gap-2 mb-4 pr-10">
          {(
            [
              ['explain', t('Explain a job'), <Sparkles key="s" size={15} />], ['search', t('Find jobs online'), <Globe key="g" size={15} />],
            ] as const
          ).map(([value, label, icon]) => (
            <button
              key={value}
              onClick={() => setTab(value)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition ${
                tab === value ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted'
              }`}
            >
              {icon}
              {label}
            </button>
          ))}
        </div>
        {tab === 'explain' ? (
          <JobAssistant key={explainText} userId={userId} initialText={explainText || undefined} onClose={onClose} onPost={onPost} />
        ) : (
          <>
            <button onClick={onClose} aria-label={tr("Close")} className="absolute right-3 top-3 sm:right-5 sm:top-5 p-2 rounded-lg text-muted-foreground hover:bg-muted">
              <X size={18} />
            </button>
            <JobSearch
              userId={userId}
              defaultProgram={program}
              onPost={onPost}
              onExplain={(text) => {
                setExplainText(text);
                setTab('explain');
              }}
            />
          </>
        )}
      </div>
    </div>,
    document.body
  );
}

function JobTypeBadge({ type }: { type: JobPosting['type'] }) {
  const t = useT();
  const styles = {
    'full-time': 'bg-blue-500/10 text-blue-700 border-blue-200',
    'part-time': 'bg-purple-500/10 text-purple-700 border-purple-200',
    'contract': 'bg-orange-500/10 text-orange-700 border-orange-200',
    'internship': 'bg-green-500/10 text-green-700 border-green-200',
  };

  const labels = {
    'full-time': 'Full-time',
    'part-time': 'Part-time',
    'contract': 'Contract',
    'internship': 'Trainee',
  };

  return (
    <span className={`px-2 py-1 rounded text-xs border ${styles[type]}`}>
      {t(labels[type])}
    </span>
  );
}

export interface JobFormData {
  title: string;
  company: string;
  location: string;
  type: string;
  salary: string;
  description: string;
  requirements: string;
  contactEmail: string;
  program: string;
}

function JobPostingForm({
  posterName,
  needsApproval,
  defaultProgram,
  initial,
  onClose,
  onPosted,
}: {
  posterName: string;
  needsApproval: boolean;
  defaultProgram: string;
  initial?: Partial<JobFormData>;
  onClose: () => void;
  onPosted: () => void;
}) {
  const t = useT();
  const [submitting, setSubmitting] = useState(false);
  const [emailAlumni, setEmailAlumni] = useState(true);
  // Who gets the email: everyone, or only the job's program (its alumni and chair)
  const [audience, setAudience] = useState<'everyone' | 'department'>(initial?.program || defaultProgram ? 'department' : 'everyone');
  const [formData, setFormData] = useState({
    title: '',
    company: '',
    location: '',
    type: 'full-time',
    salary: '',
    description: '',
    requirements: '',
    contactEmail: '',
    program: defaultProgram,
    ...initial,
    // Keep the usual program (e.g. a chair's own) when the AI didn't pick one
    ...(initial && !initial.program ? { program: defaultProgram } : {}),
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const { data: { user } } = await supabase.auth.getUser();
    const emailAudience = emailAlumni ? (formData.program ? audience : 'everyone') : null;
    const row = {
      title: formData.title.trim(),
      company: formData.company.trim(),
      location: formData.location.trim(),
      type: formData.type,
      salary: formData.salary.trim() || null,
      description: formData.description.trim(),
      requirements: formData.requirements.split('\n').map((r) => r.trim()).filter(Boolean),
      contact_email: formData.contactEmail.trim(),
      posted_by: posterName,
      program: splitPrograms(formData.program)[0] || null,
      created_by: user?.id,
    };
    const programs = splitPrograms(formData.program);
    let { data: created, error } = await supabase
      .from('jobs')
      .insert({ ...row, programs, email_audience: emailAudience })
      .select('id, status')
      .single();
    // Database without the approval update yet: post the old way
    if (error && /email_audience|status|programs/.test(error.message)) {
      ({ data: created, error } = await supabase.from('jobs').insert(row).select('id').single() as any);
    }
    if (error) {
      setSubmitting(false);
      toast.error(friendlyError(error, 'Could not post the job.'));
      return;
    }
    const live = !created?.status || created.status === 'approved';
    if (!live) {
      toast.success(t('Sent to Alumni Affairs for approval. It will appear on the Job Board once approved.'));
    } else if (emailAudience && created) {
      const { data: mail, error: mailError } = await supabase.functions.invoke('notify-job', {
        body: { jobId: created.id, audience: emailAudience },
      });
      if (mailError) {
        toast.warning(`${tr('Job posted, but the email could not be sent.')} ${await functionError(mailError)}`, { duration: 10000 });
      } else {
        if (mail?.failed) toast.warning(tr(plural(mail.failed, '{n} email could not be delivered.', '{n} emails could not be delivered.'), { n: mail.failed }));
        toast.success(t(plural(mail?.sent ?? 0, 'Job posted and emailed to {n} person (including your copy).', 'Job posted and emailed to {n} people (including your copy).'), { n: mail?.sent ?? 0 }));
      }
    } else {
      toast.success(t('Job posted!'));
    }
    setSubmitting(false);
    onPosted();
  };

  // Close with the Escape key
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !submitting && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, submitting]);

  // Rendered on <body> so the backdrop covers the whole screen
  const field = 'w-full px-3.5 py-2.5 bg-input-background border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-ring text-sm';
  const label = 'block text-sm font-medium mb-1.5';
  const TYPES: [string, string][] = [['full-time', 'Full-time'], ['part-time', 'Part-time'], ['contract', 'Contract'], ['internship', 'Trainee']];
  const reqs = formData.requirements.split('\n').map((r) => r.trim()).filter(Boolean);
  const chosen = splitPrograms(formData.program);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4" role="dialog" aria-modal="true" aria-label={tr("Post a job")}>
      <div className="absolute inset-0 bg-slate-900/40 animate-in fade-in duration-200" onClick={() => !submitting && onClose()} />
      <div className="relative w-full max-w-5xl max-h-[92vh] overflow-hidden bg-card rounded-2xl shadow-2xl animate-in fade-in zoom-in-95 duration-200 flex flex-col">
        {/* Header band */}
        <div className="flex items-start justify-between gap-3 px-6 py-5 bg-[#002060] text-white">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              <Briefcase size={20} className="text-[#f5c400]" />
            </span>
            <div>
              <h3 className="font-semibold text-lg leading-tight">{t('Post a Job Opportunity')}</h3>
              <p className="text-xs text-white/75 mt-0.5">
                {initial ? t('Filled in by the AI Assistant. Check every field before posting.') : <>{t('Fields marked')} <Req /> {t('are required.')}</>}
              </p>
              {needsApproval && (
                <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium rounded-lg bg-white/10 text-[#f5c400] px-2.5 py-1.5">
                  <Hourglass size={13} /> {t('Alumni Affairs reviews every job before it goes live. Any email is sent after approval.')}
                </p>
              )}
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-white/80 hover:bg-white/10" aria-label={tr("Close")}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 lg:grid-cols-[1fr_340px]">
            {/* Form */}
            <div className="p-6 space-y-7 min-w-0">
              <Section n={1} title={t('The job')}>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className={label} htmlFor="job-title">{t('Job Title')} <Req /></label>
                    <input id="job-title" type="text" required value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} className={field} placeholder={tr("e.g. Software Engineer")} />
                  </div>
                  <div>
                    <label className={label} htmlFor="job-company">{t('Company')} <Req /></label>
                    <input id="job-company" type="text" required value={formData.company} onChange={(e) => setFormData({ ...formData, company: e.target.value })} className={field} placeholder={tr("e.g. TechHub Philippines")} />
                  </div>
                  <div>
                    <label className={label} htmlFor="job-location">{t('Location')} <Req /></label>
                    <input id="job-location" type="text" required value={formData.location} onChange={(e) => setFormData({ ...formData, location: e.target.value })} className={field} placeholder={tr("e.g. Mamburao, Occidental Mindoro")} />
                  </div>
                  <div>
                    <label className={label} htmlFor="job-salary">{t('Salary Range (Optional)')}</label>
                    <input id="job-salary" type="text" value={formData.salary} onChange={(e) => setFormData({ ...formData, salary: e.target.value })} className={field} placeholder={tr("e.g. ₱25,000 - ₱35,000/month")} />
                  </div>
                </div>
                <div>
                  <span className={label}>{t('Job Type')} <Req /></span>
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Job Type')}>
                    {TYPES.map(([value, name]) => (
                      <label
                        key={value}
                        className={`px-4 py-2 rounded-xl border text-sm cursor-pointer select-none transition-colors ${formData.type === value ? 'bg-primary text-primary-foreground border-primary font-semibold' : 'bg-input-background border-border hover:bg-muted'}`}
                      >
                        <input type="radio" name="job-type" value={value} className="sr-only" checked={formData.type === value} onChange={() => setFormData({ ...formData, type: value })} />
                        {t(name)}
                      </label>
                    ))}
                  </div>
                </div>
              </Section>

              <Section n={2} title={t('Who it is for')} sub={t('Choose one or more, or none for any program.')}>
                <div className="flex flex-wrap gap-2" role="group" aria-label={t('Related Programs')}>
                  {PROGRAMS.map((p) => {
                    const on = chosen.includes(p.code);
                    return (
                      <label
                        key={p.code}
                        title={p.name}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-sm cursor-pointer select-none transition-colors ${on ? 'bg-primary text-primary-foreground border-primary font-semibold' : 'bg-input-background border-border hover:bg-muted'}`}
                      >
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={on}
                          onChange={() =>
                            setFormData({ ...formData, program: (on ? chosen.filter((c) => c !== p.code) : PROGRAMS.map((x) => x.code).filter((c) => c === p.code || chosen.includes(c))).join(', ') })
                          }
                        />
                        {on && <CheckCircle2 size={14} />}
                        {p.code}
                      </label>
                    );
                  })}
                </div>
              </Section>

              <Section n={3} title={t('Details')}>
                <div>
                  <label className={label} htmlFor="job-desc">{t('Job Description')} <Req /></label>
                  <textarea id="job-desc" required value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} rows={4} className={`${field} resize-y`} placeholder={t('Describe the job role and responsibilities...')} />
                </div>
                <div>
                  <label className={label} htmlFor="job-reqs">{t('Requirements')} <Req /></label>
                  <textarea id="job-reqs" required value={formData.requirements} onChange={(e) => setFormData({ ...formData, requirements: e.target.value })} rows={4} className={`${field} resize-y`} placeholder={t('List requirements (one per line)')} />
                  <p className="text-xs text-muted-foreground mt-1">{t('Enter each requirement on a new line')}</p>
                </div>
                <div>
                  <label className={label} htmlFor="job-email">{t('Contact Email (Optional)')}</label>
                  <input id="job-email" type="email" value={formData.contactEmail} onChange={(e) => setFormData({ ...formData, contactEmail: e.target.value })} className={field} placeholder={tr("e.g. hr@company.com")} />
                </div>
              </Section>

              <Section n={4} title={t('Share it')}>
                <div className="rounded-xl bg-muted/50 p-3.5 text-sm space-y-3">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input type="checkbox" checked={emailAlumni} onChange={(e) => setEmailAlumni(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[#002060]" />
                    <span>
                      <span className="font-medium">{t('Email this job')}</span>
                      <span className="block text-xs text-muted-foreground">{t('You also get a copy. People who turned off job emails are skipped.')}</span>
                    </span>
                  </label>
                  {emailAlumni && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pl-6">
                      {(
                        [
                          ['everyone', t('Everyone'), t('All alumni, program chairs and Alumni Affairs')],
                          [
                            'department',
                            !formData.program
                              ? t('My department only')
                              : chosen.length > 1
                                ? t('{program} departments only', { program: formData.program })
                                : t('{program} department only', { program: formData.program }),
                            !formData.program
                              ? t('Choose a Related Program above first')
                              : chosen.length > 1
                                ? t('Alumni and program chairs of {program}', { program: formData.program })
                                : t('{program} alumni and the {program} chair', { program: formData.program }),
                          ],
                        ] as const
                      ).map(([value, title, sub]) => {
                        const disabled = value === 'department' && !formData.program;
                        const selected = (formData.program ? audience : 'everyone') === value;
                        return (
                          <button
                            key={value}
                            type="button"
                            disabled={disabled}
                            onClick={() => setAudience(value)}
                            className={`rounded-xl p-3 text-left ring-2 transition disabled:opacity-50 disabled:cursor-not-allowed ${selected ? 'ring-primary bg-card' : 'ring-transparent bg-card/60 hover:ring-border'}`}
                          >
                            <span className="block font-semibold text-sm">{title}</span>
                            <span className="block text-xs text-muted-foreground">{sub}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </Section>
            </div>

            {/* Live preview */}
            <aside className="border-t lg:border-t-0 lg:border-l border-border bg-muted/30 p-6 min-w-0">
              <div className="lg:sticky lg:top-0 space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('Preview')}</p>
                <div className="rounded-2xl bg-card border border-border shadow-sm p-5 space-y-3">
                  <div className="flex items-start gap-3">
                    <span className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <Briefcase size={18} />
                    </span>
                    <div className="min-w-0">
                      <p className={`font-semibold leading-tight break-words ${formData.title ? '' : 'text-muted-foreground'}`}>{formData.title || t('Job title')}</p>
                      <p className="text-sm text-muted-foreground break-words">{formData.company || t('Company')}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    <span className="rounded-full bg-primary/10 text-primary px-2.5 py-1 font-semibold">{t(TYPES.find(([v]) => v === formData.type)?.[1] || 'Full-time')}</span>
                    {formData.location && <span className="rounded-full bg-muted px-2.5 py-1 inline-flex items-center gap-1"><MapPin size={12} /> {formData.location}</span>}
                    {formData.salary && <span className="rounded-full bg-emerald-50 text-emerald-800 px-2.5 py-1 inline-flex items-center gap-1"><Banknote size={12} /> {formData.salary}</span>}
                    {chosen.map((c) => (
                      <span key={c} className="rounded-full bg-[#f5c400]/20 text-[#6b5400] px-2.5 py-1 font-semibold">{c}</span>
                    ))}
                  </div>
                  {formData.description && <p className="text-sm text-foreground/90 whitespace-pre-wrap line-clamp-6 break-words">{formData.description}</p>}
                  {!!reqs.length && (
                    <ul className="text-sm list-disc pl-5 space-y-0.5">
                      {reqs.slice(0, 5).map((r, i) => <li key={i} className="break-words">{r}</li>)}
                      {reqs.length > 5 && <li className="list-none text-muted-foreground">+{reqs.length - 5} {t('more')}</li>}
                    </ul>
                  )}
                  <p className="text-xs text-muted-foreground border-t border-border pt-2">{t('Posted by')} {posterName}</p>
                </div>
                <p className="text-xs text-muted-foreground">{t('This is how alumni will see your post on the Job Board.')}</p>
              </div>
            </aside>
          </div>

          {/* Footer */}
          <div className="flex flex-row-reverse gap-3 px-6 py-4 border-t border-border bg-card">
            <button type="submit" disabled={submitting} className="px-6 py-2.5 bg-primary text-primary-foreground rounded-xl font-semibold hover:opacity-90 transition-opacity disabled:opacity-60">
              {submitting ? t('Posting...') : t('Post Job')}
            </button>
            <button type="button" onClick={onClose} className="px-6 py-2.5 bg-secondary text-secondary-foreground rounded-xl hover:bg-secondary/80 transition-colors">
              {t('Cancel')}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

/** A numbered step of the job form. Kept outside the form so typing never remounts its fields. */
function Section({ n, title, sub, children }: { n: number; title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2.5">
        <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-xs font-bold flex items-center justify-center shrink-0">{n}</span>
        <div>
          <h4 className="font-semibold text-sm leading-tight">{title}</h4>
          {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
        </div>
      </div>
      <div className="pl-8 space-y-4">{children}</div>
    </section>
  );
}

/** "BSIT, BSOA" (or a single code) -> ['BSIT', 'BSOA'] */
function splitPrograms(value: string | null | undefined): string[] {
  return (value || '').split(',').map((v) => v.trim()).filter(Boolean);
}
