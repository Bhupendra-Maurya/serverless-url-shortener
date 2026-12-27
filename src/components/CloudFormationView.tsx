import React, {useEffect, useState} from 'react';
import {Check, Copy, Download, FileCode2} from 'lucide-react';
import {fetchCloudFormationFiles} from '../lib/api.ts';
import type {CloudFormationFile} from '../types.ts';

interface CloudFormationViewProps {
  onNotify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

const AWS_REGIONS = [
  'us-east-1',
  'us-west-2',
  'eu-west-1',
  'eu-central-1',
  'ap-south-1',
  'ap-southeast-1',
  'ap-northeast-1',
];

export const CloudFormationView: React.FC<CloudFormationViewProps> = ({onNotify}) => {
  const [stackName, setStackName] = useState('url-shortener');
  const [region, setRegion] = useState('us-east-1');
  const [ownerEmail, setOwnerEmail] = useState('you@example.com');
  const [monthlyBudget, setMonthlyBudget] = useState(5);
  const [enforceCognitoAuth, setEnforceCognitoAuth] = useState(true);

  const [files, setFiles] = useState<CloudFormationFile[]>([]);
  const [selectedId, setSelectedId] = useState('template');
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchCloudFormationFiles({
      stackName: stackName.trim() || 'url-shortener',
      region,
      ownerEmail: ownerEmail.trim() || 'you@example.com',
      monthlyBudget: Number(monthlyBudget) || 5,
      enforceCognitoAuth,
    })
      .then((res) => {
        if (!cancelled) {
          setFiles(res.files);
          if (!res.files.some((f) => f.id === selectedId) && res.files[0]) {
            setSelectedId(res.files[0].id);
          }
        }
      })
      .catch(() => {
        if (!cancelled) onNotify('Failed to load CloudFormation bundle.', 'error');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [stackName, region, ownerEmail, monthlyBudget, enforceCognitoAuth]);

  const activeFile = files.find((f) => f.id === selectedId) ?? files[0] ?? null;

  async function handleCopy(file: CloudFormationFile) {
    try {
      await navigator.clipboard.writeText(file.content);
      setCopiedId(file.id);
      onNotify(`Copied ${file.filename}.`, 'success');
      window.setTimeout(() => setCopiedId((prev) => (prev === file.id ? null : prev)), 1800);
    } catch {
      onNotify('Clipboard access denied by browser.', 'error');
    }
  }

  function handleDownload(file: CloudFormationFile) {
    const blob = new Blob([file.content], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify(`Downloaded ${file.filename}.`, 'success');
  }

  const deployCommand = `OWNER_EMAIL=${ownerEmail || 'you@example.com'} STACK_NAME=${stackName || 'url-shortener'} AWS_REGION=${region} MONTHLY_BUDGET_USD=${monthlyBudget} ENFORCE_COGNITO_AUTH=${enforceCognitoAuth} bash aws/deploy.sh`;

  async function handleCopyCommand() {
    try {
      await navigator.clipboard.writeText(deployCommand);
      setCopiedId('cmd');
      onNotify('Deploy command copied.', 'success');
      window.setTimeout(() => setCopiedId((prev) => (prev === 'cmd' ? null : prev)), 1800);
    } catch {
      onNotify('Clipboard access denied.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      {/* Parameter Customizer */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            AWS CloudFormation scripts
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Customize parameters below to generate your ready-to-deploy template, parameter file, deployment script, and Python 3.13 Lambda handlers.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label htmlFor="cfn-stack" className="block text-xs font-medium text-slate-700 mb-1.5">
              Stack name
            </label>
            <input
              id="cfn-stack"
              type="text"
              value={stackName}
              onChange={(e) => setStackName(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
              className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600"
            />
          </div>
          <div>
            <label htmlFor="cfn-region" className="block text-xs font-medium text-slate-700 mb-1.5">
              AWS region
            </label>
            <select
              id="cfn-region"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600"
            >
              {AWS_REGIONS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cfn-email" className="block text-xs font-medium text-slate-700 mb-1.5">
              Owner email (SNS &amp; budget)
            </label>
            <input
              id="cfn-email"
              type="email"
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600"
            />
          </div>
          <div>
            <label htmlFor="cfn-budget" className="block text-xs font-medium text-slate-700 mb-1.5">
              Monthly budget (USD)
            </label>
            <input
              id="cfn-budget"
              type="number"
              min={1}
              value={monthlyBudget}
              onChange={(e) => setMonthlyBudget(Number(e.target.value))}
              className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/25 focus:border-amber-600"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-slate-100">
          <label className="inline-flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={enforceCognitoAuth}
              onChange={(e) => setEnforceCognitoAuth(e.target.checked)}
              className="w-4 h-4 accent-amber-700 rounded cursor-pointer"
            />
            <span>Enforce Cognito JWT auth in the deployed Management Lambda (recommended for production)</span>
          </label>
        </div>

        <div className="bg-slate-950 rounded-lg px-4 py-3 flex items-center justify-between gap-3">
          <code className="text-xs font-mono text-slate-200 overflow-x-auto whitespace-nowrap">
            {deployCommand}
          </code>
          <button
            type="button"
            onClick={handleCopyCommand}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md shrink-0 cursor-pointer"
          >
            {copiedId === 'cmd' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            Copy
          </button>
        </div>
      </section>

      {/* File Browser & Code Preview */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-4">
        <div className="lg:col-span-1 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/60 p-3 space-y-1">
          <div className="px-3 py-2 text-xs font-medium text-slate-500">Bundle files (in /aws)</div>
          {files.map((file) => (
            <button
              key={file.id}
              type="button"
              onClick={() => setSelectedId(file.id)}
              className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors flex items-start gap-2.5 cursor-pointer ${
                activeFile?.id === file.id
                  ? 'bg-white border border-slate-200 text-slate-900 shadow-xs'
                  : 'border border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
              }`}
            >
              <FileCode2 className={`w-4 h-4 mt-0.5 shrink-0 ${activeFile?.id === file.id ? 'text-amber-700' : 'text-slate-400'}`} />
              <div className="min-w-0">
                <div className="text-xs font-medium truncate">{file.title}</div>
                <div className="text-xs font-mono text-slate-500 truncate">{file.path}</div>
              </div>
            </button>
          ))}
        </div>

        <div className="lg:col-span-3 flex flex-col min-w-0">
          {activeFile && (
            <>
              <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 font-mono truncate">{activeFile.path}</div>
                  <p className="text-xs text-slate-500 mt-0.5">{activeFile.description}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy(activeFile)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copiedId === activeFile.id ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedId === activeFile.id ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(activeFile)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-amber-700 hover:bg-amber-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </button>
                </div>
              </div>

              <div className="bg-slate-950 text-slate-100 overflow-auto max-h-[600px] flex-1">
                {loading ? (
                  <div className="p-6 text-xs font-mono text-slate-400">Updating template…</div>
                ) : (
                  <pre className="p-5 text-xs font-mono leading-relaxed">
                    <code>{activeFile.content}</code>
                  </pre>
                )}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
};
