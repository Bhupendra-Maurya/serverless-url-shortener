import React, {useEffect, useState} from 'react';
import {Lock, Server} from 'lucide-react';
import {fetchCognitoArchitecture} from '../lib/api.ts';
import type {CognitoArchitectureInfo} from '../types.ts';

const INFRA_COMPONENTS = [
  {service: 'Amazon CloudFront', role: 'Single HTTPS entry point & routing', config: 'Caching disabled for /api/* and /r/*'},
  {service: 'Amazon S3', role: 'Hosts the React dashboard', config: 'Public access blocked; read through Origin Access Control (OAC)'},
  {service: 'Lambda Function URLs', role: 'HTTPS endpoints for Lambda', config: 'Separate URL for Management and Redirect paths'},
  {service: 'AWS Lambda', role: 'Application logic (Python 3.13)', config: '3 functions, short timeouts, separate least-privilege IAM roles'},
  {service: 'Amazon DynamoDB', role: 'Single-table link & click storage', config: 'Provisioned capacity (5/5 RCU/WCU) + OwnerIndex GSI'},
  {service: 'Amazon Cognito', role: 'Owner sign-in (backend setup)', config: 'Self-registration disabled; auth bypass enabled in preview UI'},
  {service: 'EventBridge Scheduler', role: 'Daily expired link cleanup', config: 'cron(0 2 * * ? *) UTC invokes Cleanup Lambda'},
  {service: 'Amazon SNS', role: 'Click threshold email alerts', config: 'One topic with confirmed owner email subscription'},
  {service: 'Amazon CloudWatch', role: 'Logs, metrics, alarms', config: '14-day retention + Lambda error & DynamoDB throttle alarms'},
  {service: 'AWS Budgets', role: 'Cost protection alerts', config: 'Actual (80%) & forecasted (100%) monthly budget emails'},
];

const API_ROUTES = [
  {method: 'POST', path: '/api/links', purpose: 'Create a short link (HTTP/HTTPS validated)', auth: 'Cognito in prod · Open in preview'},
  {method: 'GET', path: '/api/links', purpose: 'List links via OwnerIndex GSI', auth: 'Cognito in prod · Open in preview'},
  {method: 'GET', path: '/api/links/{code}/stats', purpose: 'View total and daily click statistics', auth: 'Cognito in prod · Open in preview'},
  {method: 'DELETE', path: '/api/links/{code}', purpose: 'Delete a link and all DAY# records', auth: 'Cognito in prod · Open in preview'},
  {method: 'GET', path: '/r/{code}', purpose: 'Atomic increment + 302 redirect (404 if expired)', auth: 'Public'},
];

export const ArchitectureView: React.FC = () => {
  const [cognito, setCognito] = useState<CognitoArchitectureInfo | null>(null);

  useEffect(() => {
    fetchCognitoArchitecture()
      .then(setCognito)
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      {/* Provided Architecture Diagram */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-5">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
              AWS Serverless Architecture
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              CloudFront acts as the single HTTPS entry point, splitting dashboard traffic (S3 via OAC), management calls (/api/*), and public redirects (/r/*).
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 whitespace-nowrap">Single-region IaC</span>
        </div>

        <div className="border border-slate-200 rounded-lg bg-slate-50 p-4 overflow-x-auto">
          <img
            src="/assets/aistudio/architecture-diagram_7e2b221b.png"
            alt="AWS Serverless URL Shortener Architecture Diagram showing CloudFront, S3 with OAC, Cognito, Redirect Lambda, Management Lambda, Cleanup Lambda, EventBridge Scheduler, DynamoDB, SNS, CloudWatch, and AWS Budgets"
            referrerPolicy="no-referrer"
            className="w-full max-w-5xl mx-auto h-auto rounded-md block"
          />
        </div>
      </section>

      {/* Cognito Architectural Setup Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="flex items-center gap-2.5">
            <Lock className="w-5 h-5 text-amber-700 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Amazon Cognito backend setup
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Configured in backend code and CloudFormation; sign-in gate is bypassed in this preview UI.
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-amber-800 whitespace-nowrap shrink-0">
            Auth enforcement: {cognito?.enabledForEnforcingAuth ? 'ON' : 'OFF (reference)'}
          </span>
        </div>

        {cognito && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
              <div>
                <dt className="text-slate-500">User Pool ID</dt>
                <dd className="mt-0.5 font-mono text-slate-900 break-all">{cognito.userPoolIdPlaceholder}</dd>
              </div>
              <div>
                <dt className="text-slate-500">App Client ID</dt>
                <dd className="mt-0.5 font-mono text-slate-900 break-all">{cognito.clientIdPlaceholder}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Self-registration</dt>
                <dd className="mt-0.5 font-medium text-slate-900 capitalize">{cognito.selfRegistration}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Token use</dt>
                <dd className="mt-0.5 font-mono text-slate-900">{cognito.tokenUse} ({cognito.ownerAttribute})</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-slate-500">Issuer URL template</dt>
                <dd className="mt-0.5 font-mono text-slate-800 break-all">{cognito.issuerUrlTemplate}</dd>
              </div>
            </dl>

            <div className="border-t lg:border-t-0 lg:border-l border-slate-200 pt-4 lg:pt-0 lg:pl-6">
              <div className="text-xs font-medium text-slate-700 mb-2">Production verification flow</div>
              <ol className="space-y-1.5 text-xs text-slate-600 list-decimal list-inside leading-relaxed">
                {cognito.verificationSteps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </section>

      {/* Infrastructure Components Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
          <Server className="w-4 h-4 text-slate-500" />
          <h2 className="text-base font-semibold text-slate-900">Infrastructure components</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50/70 border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 px-6 whitespace-nowrap">AWS Service</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-6">Key configuration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {INFRA_COMPONENTS.map((row) => (
                <tr key={row.service} className="hover:bg-slate-50/60">
                  <td className="py-3 px-6 font-medium text-slate-900 whitespace-nowrap">{row.service}</td>
                  <td className="py-3 px-4 text-slate-700">{row.role}</td>
                  <td className="py-3 px-6 text-slate-600">{row.config}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* DynamoDB Data Model + API Contract */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">DynamoDB single-table model</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2.5 px-6">Record</th>
                  <th className="py-2.5 px-3">PK</th>
                  <th className="py-2.5 px-3">SK</th>
                  <th className="py-2.5 px-6">Attributes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-900 whitespace-nowrap">Link</td>
                  <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">LINK#&lt;code&gt;</td>
                  <td className="py-3 px-3 font-mono text-amber-800 whitespace-nowrap">META</td>
                  <td className="py-3 px-6 text-slate-600">destination, owner, createdAt, expiresAt, totalClicks, alertThreshold</td>
                </tr>
                <tr>
                  <td className="py-3 px-6 font-medium text-slate-900 whitespace-nowrap">Daily stats</td>
                  <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">LINK#&lt;code&gt;</td>
                  <td className="py-3 px-3 font-mono text-amber-800 whitespace-nowrap">DAY#&lt;date&gt;</td>
                  <td className="py-3 px-6 text-slate-600">clickCount (atomic increment)</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">API contract</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-2.5 px-6">Method</th>
                  <th className="py-2.5 px-3">Path</th>
                  <th className="py-2.5 px-6">Auth</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {API_ROUTES.map((route) => (
                  <tr key={`${route.method}-${route.path}`}>
                    <td className="py-2.5 px-6 font-mono font-semibold text-slate-900 whitespace-nowrap">{route.method}</td>
                    <td className="py-2.5 px-3 font-mono text-amber-800 whitespace-nowrap">{route.path}</td>
                    <td className="py-2.5 px-6 text-slate-600">{route.auth}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
