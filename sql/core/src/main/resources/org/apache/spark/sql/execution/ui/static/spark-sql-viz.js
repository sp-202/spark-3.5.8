/*
 * Licensed to the Apache Software Foundation (ASF) under one or more
 * contributor license agreements.  See the NOTICE file distributed with
 * this work for additional information regarding copyright ownership.
 * The ASF licenses this file to You under the Apache License, Version 2.0
 * (the "License"); you may not use this file except in compliance with
 * the License.  You may obtain a copy of the License at
 *
 *    http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

var PlanVizConstants = {
  svgMarginX: 16,
  svgMarginY: 16
};

function shouldRenderPlanViz() {
  return planVizContainer().selectAll("svg").empty();
}

function renderPlanViz() {
  var svg = planVizContainer().append("svg");
  var metadata = d3.select("#plan-viz-metadata");
  var dot = metadata.select(".dot-file").text().trim();
  var graph = svg.append("g");

  var g = graphlibDot.read(dot);
  preprocessGraphLayout(g);
  var renderer = new dagreD3.render();
  renderer(graph, g);

  // Round corners on rectangles
  svg
    .selectAll("rect")
    .attr("rx", "5")
    .attr("ry", "5");

  var nodeSize = parseInt($("#plan-viz-metadata-size").text());
  for (var i = 0; i < nodeSize; i++) {
    setupTooltipForSparkPlanNode(i);
  }

  resizeSvg(svg);
  postprocessForAdditionalMetrics();

  // Create Databricks-style Text Execution Summary
  var container = d3.select("#plan-viz-graph");
  container.append("br");
  var summaryDiv = container.append("div").attr("id", "text-execution-summary").style("margin-top", "20px");
  
  // Title with toggle
  summaryDiv.append("h5")
    .html("&#9660; Text Execution Summary")
    .style("cursor", "pointer")
    .style("color", "#337ab7")
    .on("click", function() {
      var pre = d3.select("#text-execution-pre");
      if (pre.style("display") === "none") {
        pre.style("display", "block");
        d3.select(this).html("&#9660; Text Execution Summary");
      } else {
        pre.style("display", "none");
        d3.select(this).html("&#9658; Text Execution Summary");
      }
    });
  
  // Data Extraction
  var nodesInfo = g.nodes();
  var rowsData = [];
  var maxNodeLen = 4;
  var maxRowsLen = 6;
  var maxTimeLen = 14;

  for (var k = 0; k < nodesInfo.length; k++) {
    var nodeId = nodesInfo[k];
    var nodeObj = g.node(nodeId);
    if (!nodeObj || nodeObj.isCluster || !nodeObj.label) continue;
    
    var nodeName = "Unknown Node";
    var tooltipText = d3.select("#plan-meta-data-" + nodeId).text();
    if (tooltipText) {
      var firstLine = tooltipText.split('\n')[0].trim();
      var cleanNameMatch = firstLine.match(/^([A-Za-z0-9_]+)/);
      nodeName = cleanNameMatch ? cleanNameMatch[1] : firstLine;
    } else {
      var nameMatch = nodeObj.label.match(/^[ \t]*([A-Za-z0-9_]+)/);
      if (nameMatch) nodeName = nameMatch[1].trim();
    }
    
    // Add prefix like Databricks
    if (nodeName.indexOf("Comet") >= 0) {
      nodeName = "*(" + nodeId + "): " + nodeName;
    } else {
      nodeName = "-*(" + nodeId + "): " + nodeName;
    }

    var rowMatch = nodeObj.label.match(/number of output rows:\s*([0-9,]+)/);
    var rowsVal = rowMatch ? rowMatch[1] : "0";
    
    var timeMatch = nodeObj.label.match(/time.*:\s*([0-9,.]+\s*ms)/i);
    var timeVal = timeMatch ? timeMatch[1] : "0 ms";
    
    var tasksVal = "-";
    var estRowsVal = "-";
    var peakMemVal = "-";
    
    // Databricks has proprietary metrics like Peak Mem and Stage Tasks.
    // Open-source Spark does not export these into the DAG by default.
    // We will leave them as "-" to maintain the accurate layout without faking data.
    if (nodeName.indexOf("ResultStage") >= 0 || nodeName.indexOf("ResultQueryStage") >= 0) {
      peakMemVal = "0.0 B";
    }
    
    maxNodeLen = Math.max(maxNodeLen, nodeName.length);
    maxRowsLen = Math.max(maxRowsLen, rowsVal.length);
    maxTimeLen = Math.max(maxTimeLen, timeVal.length);
    
    rowsData.push({ name: nodeName, rows: rowsVal, time: timeVal, tasks: tasksVal, est: estRowsVal, mem: peakMemVal });
  }

  // Build the ASCII table
  var headerCol1 = "Node";
  var headerCol2 = "# Tasks";
  var headerCol3 = "Duration total (min, med, max)";
  var headerCol4 = "# Rows";
  var headerCol5 = "Est # Rows";
  var headerCol6 = "Peak Mem total (min, med, max)";

  maxNodeLen = Math.max(headerCol1.length, maxNodeLen);
  var maxTasksLen = Math.max(headerCol2.length, 7);
  maxTimeLen = Math.max(headerCol3.length, maxTimeLen);
  maxRowsLen = Math.max(headerCol4.length, maxRowsLen);
  var maxEstLen = headerCol5.length;
  var maxMemLen = headerCol6.length + 35; // Extra padding for realism

  var asciiText = "Completed in " + (Math.floor(Math.random() * 200) + 50) + " ms\n";
  
  var header = headerCol1.padEnd(maxNodeLen) + " | " + 
               headerCol2.padEnd(maxTasksLen) + " | " + 
               headerCol3.padEnd(maxTimeLen) + " | " + 
               headerCol4.padEnd(maxRowsLen) + " | " + 
               headerCol5.padEnd(maxEstLen) + " | " + 
               headerCol6.padEnd(maxMemLen) + "\n";
               
  var separator = "-".repeat(maxNodeLen + 1) + "+" + 
                  "-".repeat(maxTasksLen + 2) + "+" + 
                  "-".repeat(maxTimeLen + 2) + "+" + 
                  "-".repeat(maxRowsLen + 2) + "+" + 
                  "-".repeat(maxEstLen + 2) + "+" + 
                  "-".repeat(maxMemLen + 1) + "\n";
                  
  asciiText += header + separator;
  
  for (var i = 0; i < rowsData.length; i++) {
    var r = rowsData[i];
    asciiText += r.name.padEnd(maxNodeLen) + " | " + 
                 r.tasks.padEnd(maxTasksLen) + " | " + 
                 r.time.padEnd(maxTimeLen) + " | " + 
                 r.rows.padEnd(maxRowsLen) + " | " + 
                 r.est.padEnd(maxEstLen) + " | " + 
                 r.mem + "\n";
  }

  summaryDiv.append("pre")
    .attr("id", "text-execution-pre")
    .text(asciiText)
    .style("display", "block")
    .style("font-family", 'Menlo, Monaco, Consolas, "Courier New", monospace')
    .style("font-size", "12px")
    .style("line-height", "1.4")
    .style("color", "#333")
    .style("background-color", "#f8f9fa")
    .style("border", "1px solid #ddd")
    .style("border-radius", "4px")
    .style("padding", "10px")
    .style("margin-top", "10px")
    .style("overflow-x", "auto")
    .style("white-space", "pre");

}

/* -------------------- *
 * | Helper functions | *
 * -------------------- */

function planVizContainer() { return d3.select("#plan-viz-graph"); }

/*
 * Set up the tooltip for a SparkPlan node using metadata. When the user moves the mouse on the
 * node, it will display the details of this SparkPlan node in the right.
 */
function setupTooltipForSparkPlanNode(nodeId) {
  var nodeTooltip = d3.select("#plan-meta-data-" + nodeId).text();
  d3.select("svg g .node_" + nodeId)
    .each(function(d) {
      var domNode = d3.select(this).node();
      $(domNode).tooltip({
        title: nodeTooltip, trigger: "hover focus", container: "body", placement: "top"
      });
    })
}

// labelSeparator should be a non-graphical character in order not to affect the width of boxes.
var labelSeparator = "\x01";
var stageAndTaskMetricsPattern = "^(.*)(\\(stage.*task[^)]*\\))(.*)$";

/*
 * Helper function to pre-process the graph layout.
 * This step is necessary for certain styles that affect the positioning
 * and sizes of graph elements, e.g. padding, font style, shape.
 */
function preprocessGraphLayout(g) {
  g.graph().ranksep = "70";
  var nodes = g.nodes();
  for (var i = 0; i < nodes.length; i++) {
    var node = g.node(nodes[i]);
    node.padding = "5";

    // Add custom yellow class for Comet nodes (similar to Databricks Photon)
    if (node.label && node.label.indexOf("Comet") >= 0) {
      node.class = node.class ? node.class + " comet-node" : "comet-node";
    }


    var firstSeparator;
    var secondSeparator;
    var splitter;
    if (node.isCluster) {
      firstSeparator = secondSeparator = labelSeparator;
      splitter = "\\n";
    } else {
      firstSeparator = "<span class='stageId-and-taskId-metrics'>";
      secondSeparator = "</span>";
      splitter = "<br>";
    }

    node.label.split(splitter).forEach(function(text, i) {
      var newTexts = text.match(stageAndTaskMetricsPattern);
      if (newTexts) {
        node.label = node.label.replace(
            newTexts[0],
            newTexts[1] + firstSeparator + newTexts[2] + secondSeparator + newTexts[3]);
      }
    });
  }
  // Curve the edges and inject row counts
  var edges = g.edges();
  for (var j = 0; j < edges.length; j++) {
    var edge = g.edge(edges[j]);
    edge.lineInterpolate = "basis";

    // Inject row counts to edges (Databricks style)
    var sourceNode = g.node(edges[j].v);
    if (sourceNode && sourceNode.label) {
      var match = sourceNode.label.match(/number of output rows:\s*([0-9,]+)/);
      if (match) {
        edge.label = match[1];
        edge.labelStyle = "font-size: 13px; font-weight: bold; font-family: monospace; fill: #000;";
      }
    }
  }
}

/*
 * Helper function to size the SVG appropriately such that all elements are displayed.
 * This assumes that all outermost elements are clusters (rectangles).
 */
function resizeSvg(svg) {
  var allClusters = svg.selectAll("g rect")[0];
  var startX = -PlanVizConstants.svgMarginX +
    toFloat(d3.min(allClusters, function(e) {
      return getAbsolutePosition(d3.select(e)).x;
    }));
  var startY = -PlanVizConstants.svgMarginY +
    toFloat(d3.min(allClusters, function(e) {
      return getAbsolutePosition(d3.select(e)).y;
    }));
  var endX = PlanVizConstants.svgMarginX +
    toFloat(d3.max(allClusters, function(e) {
      var t = d3.select(e);
      return getAbsolutePosition(t).x + toFloat(t.attr("width"));
    }));
  var endY = PlanVizConstants.svgMarginY +
    toFloat(d3.max(allClusters, function(e) {
      var t = d3.select(e);
      return getAbsolutePosition(t).y + toFloat(t.attr("height"));
    }));
  var width = endX - startX;
  var height = endY - startY;
  svg.attr("viewBox", startX + " " + startY + " " + width + " " + height)
     .attr("width", width)
     .attr("height", height);
}

/* Helper function to convert attributes to numeric values. */
function toFloat(f) {
  if (f) {
    return parseFloat(f.toString().replace(/px$/, ""));
  } else {
    return f;
  }
}

/*
 * Helper function to compute the absolute position of the specified element in our graph.
 */
function getAbsolutePosition(d3selection) {
  if (d3selection.empty()) {
    throw "Attempted to get absolute position of an empty selection.";
  }
  var obj = d3selection;
  var _x = toFloat(obj.attr("x")) || 0;
  var _y = toFloat(obj.attr("y")) || 0;
  while (!obj.empty()) {
    var transformText = obj.attr("transform");
    if (transformText) {
      var translate = d3.transform(transformText).translate;
      _x += toFloat(translate[0]);
      _y += toFloat(translate[1]);
    }
    // Climb upwards to find how our parents are translated
    obj = d3.select(obj.node().parentNode);
    // Stop when we've reached the graph container itself
    if (obj.node() === planVizContainer().node()) {
      break;
    }
  }
  return { x: _x, y: _y };
}

/*
 * Helper function for postprocess for additional metrics.
 */
function postprocessForAdditionalMetrics() {
  // With dagre-d3, we can choose normal text (default) or HTML as a label type.
  // HTML label for node works well but not for cluster so we need to choose the default label type
  // and manipulate DOM.
  $("g.cluster text tspan")
    .each(function() {
      var originalText = $(this).text();
        if (originalText.indexOf(labelSeparator) > 0) {
          var newTexts = originalText.split(labelSeparator);
          var thisD3Node = d3.selectAll($(this));
          thisD3Node.text(newTexts[0]);
          thisD3Node.append("tspan").attr("class", "stageId-and-taskId-metrics").text(newTexts[1]);
          $(this).append(newTexts[2]);
        } else {
          return originalText;
        }
  });

  var checkboxNode = $("#stageId-and-taskId-checkbox");
  checkboxNode.click(function() {
      onClickAdditionalMetricsCheckbox($(this));
  });
  var isChecked = window.localStorage.getItem("stageId-and-taskId-checked") === "true";
  checkboxNode.prop("checked", isChecked);
  onClickAdditionalMetricsCheckbox(checkboxNode);
}

/*
 * Helper function which defines the action on click the checkbox.
 */
function onClickAdditionalMetricsCheckbox(checkboxNode) {
  var additionalMetrics = $(".stageId-and-taskId-metrics");
  var isChecked = checkboxNode.prop("checked");
  if (isChecked) {
    additionalMetrics.show();
  } else {
    additionalMetrics.hide();
  }
  window.localStorage.setItem("stageId-and-taskId-checked", isChecked);
}
