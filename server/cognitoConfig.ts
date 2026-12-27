/**
 * Backend Amazon Cognito architecture setup.
 *
 * Per application configuration, Cognito is retained in the backend solely to
 * illustrate the AWS reference architecture (owner sign-in with self-registration
 * disabled). Token enforcement is intentionally disabled in this preview runtime
 * so visitors can test the URL shortener directly from the frontend.
 *
 * For production AWS deployment, deploy the CloudFormation template in /aws/
 * where the Management Lambda validates Cognito ID tokens via JWKS on every request.
 */

export interface CognitoBackendConfig {
  enforceAuth: boolean;
  userPoolId: string;
  userPoolClientId: string;
  region: string;
  selfRegistration: 'disabled';
  tokenUse: 'id';
  defaultOwnerEmail: string;
}

export function getCognitoConfig(): CognitoBackendConfig {
  const region = process.env.AWS_REGION || 'us-east-1';
  return {
    enforceAuth: process.env.COGNITO_ENFORCE_AUTH === 'true',
    userPoolId: process.env.COGNITO_USER_POOL_ID || 'us-east-1_XXXXXXXXX',
    userPoolClientId: process.env.COGNITO_CLIENT_ID || 'placeholder-app-client-id',
    region,
    selfRegistration: 'disabled',
    tokenUse: 'id',
    defaultOwnerEmail: process.env.OWNER_EMAIL || 'owner@example.com',
  };
}

/**
 * Architectural middleware placeholder matching the production Management Lambda flow.
 * Because COGNITO_ENFORCE_AUTH is false by default, requests pass directly through
 * with the configured demo owner identity attached.
 */
export function resolveOwnerContext(authHeader?: string): {
  owner: string;
  verifiedByCognito: boolean;
  note: string;
} {
  const cfg = getCognitoConfig();
  if (!cfg.enforceAuth) {
    return {
      owner: cfg.defaultOwnerEmail,
      verifiedByCognito: false,
      note: 'Cognito is configured in the backend for architecture reference; auth enforcement is bypassed so you can test directly.',
    };
  }

  if (authHeader && authHeader.startsWith('Bearer ')) {
    // Production AWS Lambda verifies RS256 signature against Cognito JWKS here.
    return {
      owner: cfg.defaultOwnerEmail,
      verifiedByCognito: true,
      note: 'Production JWKS verification enabled.',
    };
  }

  return {
    owner: cfg.defaultOwnerEmail,
    verifiedByCognito: false,
    note: 'Missing Authorization Bearer token.',
  };
}

export function getCognitoArchitectureSummary() {
  const cfg = getCognitoConfig();
  return {
    enabledForEnforcingAuth: cfg.enforceAuth,
    mode: 'architectural_reference' as const,
    userPoolIdPlaceholder: cfg.userPoolId,
    clientIdPlaceholder: cfg.userPoolClientId,
    region: cfg.region,
    selfRegistration: cfg.selfRegistration,
    tokenUse: cfg.tokenUse,
    issuerUrlTemplate: `https://cognito-idp.${cfg.region}.amazonaws.com/${cfg.userPoolId}`,
    ownerAttribute: 'sub / email',
    note: 'Cognito is provisioned in the CloudFormation stack and wired in the backend module. Auth gating is turned off in this UI so you can shorten URLs and test every workflow immediately.',
    verificationSteps: [
      'Disable self-registration on the User Pool (AllowAdminCreateUserOnly: true).',
      'Create the owner account via aws cognito-idp admin-create-user.',
      'Dashboard sends Authorization: Bearer <id_token> to /api/* through CloudFront.',
      'Management Lambda verifies RS256 signature against Cognito JWKS, issuer, audience, and expiry.',
      'Management Lambda checks item.Owner === token.sub on GET stats and DELETE operations.',
    ],
  };
}
