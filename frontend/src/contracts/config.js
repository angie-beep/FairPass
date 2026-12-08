async function readJSON(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Start the local chain and deploy FairPass before opening the dApp.");
  return response.json();
}

export async function loadContractConfig() {
  const [deployment, abi] = await Promise.all([readJSON("/deployment.json"), readJSON("/abi.json")]);
  return { ...deployment, abi };
}
