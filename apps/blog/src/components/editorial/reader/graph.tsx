import Link from "next/link";
import type { ChangeEvent, MouseEvent } from "react";
import { useCallback, useState } from "react";
import type { ConceptNode, EditorialLocale } from "./model";
import { conceptHref, copy } from "./model";

type Relationship = ConceptNode["relations"][number]["kind"];
type TopicFilter = ConceptNode["domain"] | "all";
type RelationshipFilter = Relationship | "all";

function GraphFilters({
  lang,
  nodes,
  onRelationship,
  onTopic,
  relationship,
  topic,
}: {
  lang: EditorialLocale;
  nodes: readonly ConceptNode[];
  onRelationship: (value: RelationshipFilter) => void;
  onTopic: (value: TopicFilter) => void;
  relationship: RelationshipFilter;
  topic: TopicFilter;
}) {
  const labels = copy[lang];
  const domains = [...new Set(nodes.map((node) => node.domain))];
  const relationships = [
    ...new Set(
      nodes.flatMap((node) => node.relations.map((edge) => edge.kind))
    ),
  ];
  const changeTopic = useCallback(
    (event: ChangeEvent<HTMLSelectElement>) => {
      onTopic(event.currentTarget.value as TopicFilter);
    },
    [onTopic]
  );
  const changeRelationship = useCallback(
    (event: ChangeEvent<HTMLSelectElement>) => {
      onRelationship(event.currentTarget.value as RelationshipFilter);
    },
    [onRelationship]
  );
  return (
    <div className="er-graph-filters">
      <label>
        {labels.topic}
        <select onChange={changeTopic} value={topic}>
          <option value="all">{labels.all}</option>
          {domains.map((domain) => (
            <option key={domain} value={domain}>
              {labels.domains[domain]}
            </option>
          ))}
        </select>
      </label>
      <label>
        {labels.relationship}
        <select onChange={changeRelationship} value={relationship}>
          <option value="all">{labels.all}</option>
          {relationships.map((kind) => (
            <option key={kind} value={kind}>
              {labels.relationships[kind]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export default function LocalGraph({
  lang,
  nodes,
}: {
  lang: EditorialLocale;
  nodes: readonly ConceptNode[];
}) {
  const [topic, setTopic] = useState<TopicFilter>("all");
  const [relationship, setRelationship] = useState<RelationshipFilter>("all");
  const [selected, setSelected] = useState<string>();
  const selectNode = useCallback((event: MouseEvent<HTMLButtonElement>) => {
    setSelected(event.currentTarget.value);
  }, []);
  const labels = copy[lang];
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const edges = nodes.flatMap((node) =>
    node.relations.flatMap((edge) => {
      const target = byId.get(edge.targetId);
      if (
        !target ||
        node.id === target.id ||
        (relationship !== "all" && edge.kind !== relationship)
      ) {
        return [];
      }
      if (topic !== "all" && node.domain !== topic && target.domain !== topic) {
        return [];
      }
      return [{ from: node, kind: edge.kind, to: target }];
    })
  );
  const connected = new Set(
    edges.flatMap((edge) => [edge.from.id, edge.to.id])
  );
  const visible = nodes.filter(
    (node) =>
      connected.has(node.id) ||
      (relationship === "all" && (topic === "all" || topic === node.domain))
  );
  const positions = visible.map((node, index) => {
    const angle = (index * Math.PI * 2) / visible.length - Math.PI / 2;
    const radius = visible.length === 1 ? 0 : 0.34;
    return {
      node,
      x: 0.5 + Math.cos(angle) * radius,
      y: 0.5 + Math.sin(angle) * radius,
    };
  });
  const positionsById = new Map(
    positions.map((position) => [position.node.id, position])
  );
  const preview = visible.find((node) => node.id === selected) ?? visible[0];

  return (
    <div className="er-graph">
      <GraphFilters
        lang={lang}
        nodes={nodes}
        onRelationship={setRelationship}
        onTopic={setTopic}
        relationship={relationship}
        topic={topic}
      />
      {positions.length > 0 && (
        <div className="er-graph-map">
          {edges.map(({ from, kind, to }) => {
            const start = positionsById.get(from.id);
            const end = positionsById.get(to.id);
            if (!(start && end)) {
              return null;
            }
            const dx = end.x - start.x;
            const dy = end.y - start.y;
            return (
              <span
                aria-hidden="true"
                className="er-graph-edge"
                data-active={preview?.id === from.id || preview?.id === to.id}
                data-kind={kind}
                key={`${from.id}-${kind}-${to.id}`}
                style={{
                  left: `${start.x * 100}%`,
                  rotate: `${Math.atan2(dy, dx)}rad`,
                  top: `${start.y * 100}%`,
                  width: `${Math.hypot(dx, dy) * 100}%`,
                }}
              />
            );
          })}
          {positions.map(({ node, x, y }) => (
            <button
              aria-label={node.title[lang]}
              aria-pressed={preview?.id === node.id}
              className="er-graph-node"
              data-topic={node.domain}
              key={node.id}
              onClick={selectNode}
              style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
              type="button"
              value={node.id}
            >
              <span>{node.title[lang]}</span>
            </button>
          ))}
        </div>
      )}
      {edges.length === 0 && (
        <p className="er-graph-empty" role="status">
          {labels.noLinks}
        </p>
      )}
      {preview ? (
        <div className="er-graph-preview">
          <span>{labels.domains[preview.domain]}</span>
          <strong>{preview.title[lang]}</strong>
          <p>{preview.definition[lang]}</p>
          {edges.some(
            (edge) => edge.from.id === preview.id || edge.to.id === preview.id
          ) && (
            <ul>
              {edges
                .filter(
                  (edge) =>
                    edge.from.id === preview.id || edge.to.id === preview.id
                )
                .map(({ from, kind, to }) => (
                  <li key={`${from.id}-${kind}-${to.id}`}>
                    {from.title[lang]} · {labels.relationships[kind]} ·{" "}
                    {to.title[lang]}
                  </li>
                ))}
            </ul>
          )}
          <Link href={conceptHref(preview.id)}>
            {labels.concept} <span aria-hidden="true">↗</span>
          </Link>
        </div>
      ) : null}
    </div>
  );
}
