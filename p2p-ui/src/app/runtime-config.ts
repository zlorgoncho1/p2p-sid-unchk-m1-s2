export type NodeOption = {
  label: string;
  url: string;
};

declare global {
  interface Window {
    __P2P_RUNTIME_CONFIG__?: {
      nodes?: NodeOption[];
    };
  }
}

const DEFAULT_NODES: NodeOption[] = [
  { label: 'Node A', url: 'http://localhost:5100' },
  { label: 'Node B', url: 'http://localhost:5001' },
  { label: 'Node C', url: 'http://localhost:5002' }
];

export function getNodeOptions(): NodeOption[] {
  const nodes = window.__P2P_RUNTIME_CONFIG__?.nodes;
  if (!Array.isArray(nodes) || nodes.length === 0) {
    return DEFAULT_NODES;
  }

  const validNodes = nodes.filter(
    (node): node is NodeOption =>
      typeof node?.label === 'string' &&
      node.label.trim().length > 0 &&
      typeof node?.url === 'string' &&
      node.url.trim().length > 0
  );

  return validNodes.length > 0 ? validNodes : DEFAULT_NODES;
}
