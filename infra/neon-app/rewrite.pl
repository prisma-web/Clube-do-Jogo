s/\bauth\.(users\b|sessions\b|mfa_factors\b|role\(\)|uid\(\)|jwt\(\))/auth_compat.$1/gi;
s/\b(FOR ROLE|TO) postgres\b/$1 CURRENT_USER/gi;
