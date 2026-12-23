# Security policy

InfraDesk can execute commands and manage credentials on the connected server. Please avoid posting exploit details, tokens, or server configuration in public issues.

## Reporting a vulnerability

Use GitHub's **Report a vulnerability** / private security advisory feature for this repository. Include the affected component, steps to reproduce, impact, and a suggested fix if you have one. If private advisories are unavailable, contact the repository owner privately through their GitHub profile before publishing details.

## Supported versions

Security fixes target the latest commit on `main`. There is no stable release branch yet.

## Operator guidance

Keep the panel behind HTTPS, protect its database and `.env` files, use distinct secrets, and run the agent with a limited operating-system account. Revoke an agent workspace token if its downloaded folder is exposed. Follow the deployment checklist in the [README](./README.md#before-a-public-deployment).
